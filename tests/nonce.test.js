'use strict';

/**
 * Nonce del puente PMU cache-safe (sin dependencias nuevas).
 *
 * Compila `src/core/wp.ts` en memoria con esbuild y mockea `fetch`/`window`
 * para verificar el refresco por admin-ajax y el reintento unico.
 */

const { buildSync } = require('esbuild');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');

function loadWp(stickerData, tienda) {
  global.window = {
    WP_STICKER_DATA: stickerData,
    PMU_TIENDA: tienda,
  };
  const result = buildSync({
    entryPoints: [path.join(root, 'src/core/wp.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node18',
    write: false,
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  const module = { exports: {} };
  // eslint-disable-next-line no-new-func
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  return module.exports;
}

function respuesta(json, ok = true) {
  return {
    ok,
    status: ok ? 200 : 500,
    json: async () => json,
  };
}

function datosBase(extra) {
  return {
    pmu: {
      baseUrl: 'https://muyunicos.com/wp-content/plugins/personalizador-pdf/',
      postUrl: 'https://muyunicos.com/wp-admin/admin-post.php',
      ajaxUrl: 'https://muyunicos.com/wp-admin/admin-ajax.php',
      nonce: 'viejo',
      ...extra,
    },
  };
}

function cuerpoCotizador(op) {
  return (nonce) => {
    const fd = new FormData();
    fd.append('action', 'pmu_cotizador');
    fd.append('op', op);
    fd.append('_wpnonce', nonce);
    return fd;
  };
}

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}`);
    throw error;
  }
}

async function main() {
  console.log('== Nonce PMU cache-safe ==');

  await test('nonce vencido: refresca por admin-ajax y reintenta una sola vez', async () => {
    const wpSticker = datosBase({});
    const tienda = { nonceVistaPrevia: 'viejo' };
    const llamadas = [];
    let posts = 0;
    let ajax = 0;
    global.fetch = async (url, opts) => {
      llamadas.push({ url, opts });
      if (url === wpSticker.pmu.ajaxUrl) {
        ajax += 1;
        assert.equal(opts.method, 'POST');
        assert.equal(opts.credentials, 'same-origin');
        assert.equal(opts.cache, 'no-store');
        assert.equal(opts.body.get('action'), 'pmu_nonce');
        return respuesta({ success: true, data: { nonce: 'nuevo' } });
      }
      if (url === wpSticker.pmu.postUrl) {
        posts += 1;
        const nonce = opts.body.get('_wpnonce');
        if (nonce === 'viejo') return respuesta({ success: false, data: 'motor:nonce:invalido' });
        return respuesta({ success: true, data: { ok: true } });
      }
      throw new Error('url inesperada: ' + url);
    };

    const wp = loadWp(wpSticker, tienda);
    assert.equal(wp.PMU_DISPONIBLE, true);
    assert.equal(wp.getPmuNonce(), 'viejo');

    const r = await wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('listar'));
    assert.equal(r.ok, true);
    assert.equal(r.json.success, true);
    assert.equal(posts, 2, 'un POST fallido + un reintento');
    assert.equal(ajax, 1, 'una sola renovacion');
    assert.equal(wp.getPmuNonce(), 'nuevo');
    assert.equal(wpSticker.pmu.nonce, 'nuevo');
    assert.equal(global.window.WP_STICKER_DATA.pmu.nonce, 'nuevo');
    assert.equal(tienda.nonceVistaPrevia, 'nuevo');
    assert.equal(wp.PMU_NONCE_ACTION, 'pmu_nonce');
    assert.equal(llamadas.filter((l) => l.url === wpSticker.pmu.ajaxUrl).length, 1);
  });

  await test('dos llamadas concurrentes comparten un solo refresco', async () => {
    const wpSticker = datosBase({});
    let ajax = 0;
    let posts = 0;
    global.fetch = async (url, opts) => {
      if (url === wpSticker.pmu.ajaxUrl) {
        ajax += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        return respuesta({ success: true, data: { nonce: 'nuevo' } });
      }
      if (url === wpSticker.pmu.postUrl) {
        posts += 1;
        const nonce = opts.body.get('_wpnonce');
        if (nonce === 'viejo') return respuesta({ success: false, data: 'motor:nonce:invalido' });
        return respuesta({ success: true, data: { ok: true } });
      }
      throw new Error('url inesperada: ' + url);
    };

    const wp = loadWp(wpSticker, {});
    const [a, b] = await Promise.all([
      wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('listar')),
      wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('historial')),
    ]);
    assert.equal(a.json.success, true);
    assert.equal(b.json.success, true);
    assert.equal(ajax, 1, 'ambas fallas comparten el mismo refresco');
    assert.equal(posts, 4, 'dos fallidas + dos reintentos');
  });

  await test('error distinto o de red no dispara refresh ni reintento', async () => {
    const wpSticker = datosBase({});
    let ajax = 0;
    let posts = 0;
    global.fetch = async (url, opts) => {
      if (url === wpSticker.pmu.ajaxUrl) { ajax += 1; return respuesta({ success: true, data: { nonce: 'nuevo' } }); }
      posts += 1;
      if (opts.body.get('op') === 'red') throw new Error('sin red');
      return respuesta({ success: false, data: 'cotizador:inactivo' });
    };

    const wp = loadWp(wpSticker, {});
    const r = await wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('listar'));
    assert.equal(r.json.data, 'cotizador:inactivo');
    assert.equal(posts, 1);
    assert.equal(ajax, 0);

    await assert.rejects(
      () => wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('red')),
      /sin red/,
    );
    assert.equal(posts, 2);
    assert.equal(ajax, 0);
  });

  await test('JSON invalido conserva cotizador:respuesta:invalida y no refresca', async () => {
    const wpSticker = datosBase({});
    let ajax = 0;
    global.fetch = async (url) => {
      if (url === wpSticker.pmu.ajaxUrl) { ajax += 1; }
      return { ok: true, status: 200, json: async () => { throw new SyntaxError('mal'); } };
    };
    const wp = loadWp(wpSticker, {});
    await assert.rejects(
      () => wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('listar')),
      (error) => error instanceof Error && error.message === 'cotizador:respuesta:invalida',
    );
    assert.equal(ajax, 0);
  });

  await test('si el endpoint de nonce falla no hay loop y se propaga el error original', async () => {
    const wpSticker = datosBase({});
    let ajax = 0;
    let posts = 0;
    global.fetch = async (url) => {
      if (url === wpSticker.pmu.ajaxUrl) {
        ajax += 1;
        return respuesta({ success: false, data: { message: 'No disponible.' } });
      }
      posts += 1;
      return respuesta({ success: false, data: 'motor:nonce:invalido' });
    };

    const wp = loadWp(wpSticker, {});
    const r = await wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('listar'));
    assert.equal(r.json.data, 'motor:nonce:invalido');
    assert.equal(posts, 1, 'sin reintento inutil con el mismo nonce');
    assert.equal(ajax, 1);
    assert.equal(wp.getPmuNonce(), 'viejo');

    global.fetch = async (url) => {
      if (url === wpSticker.pmu.ajaxUrl) {
        ajax += 1;
        throw new Error('endpoint caido');
      }
      posts += 1;
      return respuesta({ success: false, data: 'motor:nonce:invalido' });
    };
    const r2 = await wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('listar'));
    assert.equal(r2.json.data, 'motor:nonce:invalido');
    assert.equal(posts, 2);
    assert.equal(ajax, 2);
  });

  await test('sin nonce inicial: PMU_DISPONIBLE se recupera por admin-ajax', async () => {
    const wpSticker = datosBase({ nonce: '' });
    let ajax = 0;
    global.fetch = async (url, opts) => {
      if (url === wpSticker.pmu.ajaxUrl) {
        ajax += 1;
        return respuesta({ success: true, data: { nonce: 'fresco' } });
      }
      const nonce = opts.body.get('_wpnonce');
      if (!nonce) return respuesta({ success: false, data: 'motor:nonce:invalido' });
      return respuesta({ success: true, data: { ok: true, nonce } });
    };

    const wp = loadWp(wpSticker, {});
    assert.equal(wp.getPmuNonce(), '');
    assert.equal(wp.PMU_DISPONIBLE, true);
    const r = await wp.pedirPmuConNonce(wpSticker.pmu.postUrl, cuerpoCotizador('listar'));
    assert.equal(r.json.success, true);
    assert.equal(r.json.data.nonce, 'fresco');
    assert.equal(ajax, 1);
  });

  await test('respeta nonceAction inyectada por el tema', async () => {
    const wpSticker = datosBase({ nonceAction: 'otra_accion' });
    let accion = '';
    global.fetch = async (url, opts) => {
      if (url === wpSticker.pmu.ajaxUrl) {
        accion = opts.body.get('action');
        return respuesta({ success: true, data: { nonce: 'nuevo' } });
      }
      return respuesta({ success: true, data: { ok: true } });
    };
    const wp = loadWp(wpSticker, {});
    await wp.refrescarPmuNonce();
    assert.equal(accion, 'otra_accion');
  });

  console.log(`\nNONCE PMU OK (${passed} tests)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});