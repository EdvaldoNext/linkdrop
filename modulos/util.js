const axios = require('axios');

function getExt(mimeType = '') {
    if (mimeType.includes('webm')) return 'webm';
    if (mimeType.includes('audio')) return 'm4a';
    return 'mp4';
}

function nomeSeguro(str) {
    return String(str || '').replace(/[^\w\s\-]/g, '').trim().slice(0, 80);
}

function decodeHtml(s) {
    return String(s || '')
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
}

function cookiesDe(resposta) {
    return (resposta.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ');
}

function hostPermitido(videoUrl, regra) {
    try {
        return regra.test(new URL(videoUrl).hostname);
    } catch {
        return false;
    }
}

async function enviarStream(res, videoUrl, { ua = 'Mozilla/5.0', referer, cookies, nome, mime = 'video/mp4' } = {}) {
    const stream = await axios.get(videoUrl, {
        responseType: 'stream',
        headers: {
            'User-Agent': ua,
            ...(referer ? { Referer: referer } : {}),
            ...(cookies ? { Cookie: cookies } : {}),
        },
        timeout: 60000,
        maxRedirects: 5,
    });

    const arquivo = `${nomeSeguro(nome) || 'video'}.mp4`;
    res.setHeader('Content-Type', stream.headers['content-type'] || mime);
    res.setHeader('Content-Disposition', `attachment; filename="${arquivo}"`);
    if (stream.headers['content-length']) {
        res.setHeader('Content-Length', stream.headers['content-length']);
    }
    stream.data.pipe(res);
}

module.exports = {
    getExt,
    nomeSeguro,
    decodeHtml,
    cookiesDe,
    hostPermitido,
    enviarStream,
};
