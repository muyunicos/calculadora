// --- DATOS INYECTADOS POR WORDPRESS (wp_localize_script) ---
// El shortcode expone window.WP_STICKER_DATA con isAdmin y las URLs del tema.
// Fallbacks para poder probar el componente fuera de WP.

interface WpStickerData {
  isAdmin?: boolean;
  assetsUrl?: string;
  configUrl?: string;
  saveUrl?: string;
  // Nonce de WordPress para el guardado (wp_create_nonce). Si el shortcode no lo
  // inyecta, el guardado sigue funcionando con la cookie de sesión + capability.
  saveNonce?: string;
  productId?: number;
  // Spec 037: puente con el plugin Personalizador PDF (el cotizador lo usa como
  // proveedor de diseño). `baseUrl` es la URL de la carpeta del plugin; el resto
  // son los endpoints que ya usan sus módulos (`PMU_TIENDA`).
  pmu?: {
    baseUrl?: string;
    postUrl?: string;
    ajaxUrl?: string;
    nonce?: string;
    /** Accion publica de admin-ajax que renueva el nonce (`pmu_nonce`). */
    nonceAction?: string;
    /** Spec 038 (F-RECETA): version del plugin (cache-bust de los modulos diferidos). */
    version?: string;
  };
}

declare global {
  interface Window {
    WP_STICKER_DATA?: WpStickerData;
    // Objetos que inyecta el plugin cuando sus módulos se cargan en esta página.
    PMU_TIENDA?: Record<string, unknown>;
    PMU_COTIZADOR?: Record<string, unknown>;
    // Spec 019 (D26): motor de galeria/visor del TEMA (`muyunicos`). La calculadora lo
    // consume cuando esta (dependencia BLANDA); si no, usa sus propios componentes.
    MU?: {
      coleccion?: (el: HTMLElement, opciones: Record<string, unknown>) => unknown;
      visor?: (opciones: Record<string, unknown>) => boolean;
      cerrar?: () => void;
      estaAbierto?: () => boolean;
    };
  }
}

const WP: WpStickerData = (typeof window !== 'undefined' && window.WP_STICKER_DATA) || {};

export const ASSETS_URL = WP.assetsUrl || './assets'; // .../tema/assets
export const CONFIG_URL = WP.configUrl || `${ASSETS_URL}/datos_config_etag.php`;
export const SAVE_URL = WP.saveUrl || `${ASSETS_URL}/guardar_datos.php`;
// Nonce opcional para el POST de guardado (si el shortcode lo inyecta).
export const SAVE_NONCE = WP.saveNonce || '';
// ID del producto "Cotizador" (usado por el fallback de la Media Library).
export const PRODUCT_ID = Number(WP.productId) || 0;
// Solo un admin real de WP puede ver/editar el modo Admin.
export const CAN_BE_ADMIN = !!WP.isAdmin;

// Número de WhatsApp del negocio (a futuro debería venir de la config).
export const WHATSAPP_PHONE = '542235331311';
// --- PUENTE CON EL PLUGIN PERSONALIZADOR PDF (spec 037) ---
// El cotizador es un CONSUMIDOR declarado del plugin: sube el original del
// comprador, compone el mockup 300x300 en el navegador y guarda sus ideas. Todos
// los datos del puente los inyecta el tema; si faltan, el paso de diseno se
// degrada (D9) y el cotizador sigue cotizando y comprando.
export const PMU_BASE = WP.pmu?.baseUrl || '';
export const PMU_POST = WP.pmu?.postUrl || '';
export const PMU_AJAX = WP.pmu?.ajaxUrl || '';
export const PMU_NONCE_ACTION = WP.pmu?.nonceAction || 'pmu_nonce';
// Spec 038 (F-RECETA): version del plugin para romper la cache de los modulos diferidos.
export const PMU_VERSION = WP.pmu?.version || '';
let noncePmu = WP.pmu?.nonce || '';
/** Nonce vigente de la sesion (puede renovarse por admin-ajax). */
export function getPmuNonce(): string {
  return noncePmu;
}
/** Con `baseUrl` y una via de POST hay puente; el nonce inicial puede recuperarse. */
export const PMU_DISPONIBLE = !!(PMU_BASE && (PMU_POST || PMU_AJAX) && (noncePmu || PMU_AJAX));

export interface PmuJson {
  success?: boolean;
  data?: unknown;
  [key: string]: unknown;
}

export interface PmuResultado {
  ok: boolean;
  json: PmuJson;
}

export type PmuCreadorCuerpo = (nonce: string) => FormData;

let refrescoEnVuelo: Promise<string> | null = null;

/**
 * Pide un nonce fresco por admin-ajax (no pasa por la cache de pagina).
 * Deduplica llamadas concurrentes; si falla devuelve el nonce anterior para
 * que el error original del endpoint siga su curso.
 */
export function refrescarPmuNonce(): Promise<string> {
  if (refrescoEnVuelo) return refrescoEnVuelo;
  if (!PMU_AJAX) return Promise.resolve(noncePmu);
  const anterior = noncePmu;
  const promesa = (async (): Promise<string> => {
    try {
      const cuerpo = new FormData();
      cuerpo.append('action', PMU_NONCE_ACTION);
      const res = await fetch(PMU_AJAX, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: cuerpo,
      });
      if (!res.ok) return anterior;
      const json = (await res.json()) as PmuJson;
      const datos = json && typeof json.data === 'object' && json.data !== null
        ? (json.data as { nonce?: unknown })
        : null;
      const nuevo = datos && typeof datos.nonce === 'string' ? datos.nonce : '';
      if (!json || json.success !== true || !nuevo) return anterior;
      noncePmu = nuevo;
      if (WP.pmu) WP.pmu.nonce = nuevo;
      if (typeof window !== 'undefined') {
        if (window.WP_STICKER_DATA?.pmu) window.WP_STICKER_DATA.pmu.nonce = nuevo;
        if (window.PMU_TIENDA && typeof window.PMU_TIENDA === 'object') {
          window.PMU_TIENDA.nonceVistaPrevia = nuevo;
        }
      }
      return nuevo;
    } catch {
      return anterior;
    }
  })();
  refrescoEnVuelo = promesa;
  promesa.then(() => {
    if (refrescoEnVuelo === promesa) refrescoEnVuelo = null;
  });
  return promesa;
}

async function enviarPmu(url: string, crearCuerpo: PmuCreadorCuerpo): Promise<PmuResultado> {
  const cuerpo = crearCuerpo(getPmuNonce());
  const res = await fetch(url, { method: 'POST', credentials: 'same-origin', body: cuerpo });
  let json: PmuJson;
  try {
    const datos = (await res.json()) as unknown;
    json = datos && typeof datos === 'object' ? (datos as PmuJson) : {};
  } catch {
    throw new Error('cotizador:respuesta:invalida');
  }
  return { ok: res.ok, json };
}

/**
 * POST del puente con reintento unico: si el servidor responde
 * `motor:nonce:invalido`, renueva el nonce y repite una sola vez.
 */
export async function pedirPmuConNonce(
  url: string,
  crearCuerpo: PmuCreadorCuerpo,
): Promise<PmuResultado> {
  const primero = await enviarPmu(url, crearCuerpo);
  if (!primero.json || primero.json.data !== 'motor:nonce:invalido') return primero;
  const anterior = getPmuNonce();
  const nuevo = await refrescarPmuNonce();
  if (!nuevo || nuevo === anterior) return primero;
  return enviarPmu(url, crearCuerpo);
}
