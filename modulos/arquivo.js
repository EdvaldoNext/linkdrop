const axios = require('axios');
const { nomeSeguro } = require('./util');

function combina() {
    return false;
}

async function stream(req, res) {
    const { url } = req.query;
    if (!url) return res.status(400).json({ erro: '"url" não fornecida' });

    const arquivoUrl = decodeURIComponent(url);
    let parsed;
    try {
        parsed = new URL(arquivoUrl);
    } catch {
        return res.status(400).json({ erro: 'URL inválida' });
    }

    if (!/^https?:$/i.test(parsed.protocol)) {
        return res.status(400).json({ erro: 'Só links http ou https são aceitos' });
    }

    const resposta = await axios.get(arquivoUrl, {
        responseType: 'stream',
        timeout: 60000,
        maxRedirects: 5,
        headers: { 'User-Agent': 'Mozilla/5.0' },
    });

    const nomeBase = nomeSeguro(parsed.pathname.split('/').pop() || 'arquivo') || 'arquivo';
    res.setHeader('Content-Type', resposta.headers['content-type'] || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${nomeBase}"`);
    if (resposta.headers['content-length']) {
        res.setHeader('Content-Length', resposta.headers['content-length']);
    }
    resposta.data.pipe(res);
}

module.exports = { combina, stream };
