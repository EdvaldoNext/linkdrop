const express = require('express');
const cors = require('cors');
const path = require('path');

const youtube = require('./modulos/youtube');
const instagram = require('./modulos/instagram');
const twitter = require('./modulos/twitter');
const facebook = require('./modulos/facebook');
const tiktok = require('./modulos/tiktok');
const xvideos = require('./modulos/xvideos');
const outros = require('./modulos/outros');
const arquivo = require('./modulos/arquivo');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use('/js', express.static(path.join(__dirname, 'js')));
app.use('/icones', express.static(path.join(__dirname, 'icones')));

const PLATAFORMAS = [instagram, twitter, facebook, tiktok, xvideos, youtube];

function plataformaDe(url) {
    return PLATAFORMAS.find(p => p.combina(url)) || null;
}

app.get('/saude', (_req, res) => {
    const mods = {};
    for (const nome of ['youtube', 'instagram', 'twitter', 'facebook', 'tiktok', 'xvideos', 'outros', 'arquivo', 'ffmpeg']) {
        try {
            require(`./modulos/${nome}`);
            mods[nome] = 'ok';
        } catch (err) {
            mods[nome] = err && err.message ? err.message : String(err);
        }
    }
    res.json({ ok: true, mods });
});

app.get('/info', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).json({ erro: '"url" não fornecida' });

    try {
        const plataforma = plataformaDe(url) || outros;
        res.json(await plataforma.info(url));
    } catch (err) {
        console.error('[/info]', err.message);
        res.status(500).json({ erro: err.message });
    }
});

function rotaStream(caminho, modulo) {
    app.get(caminho, async (req, res) => {
        try {
            await modulo.stream(req, res);
        } catch (err) {
            console.error(`[${caminho}]`, err.message);
            if (!res.headersSent) res.status(500).json({ erro: err.message });
        }
    });
}

rotaStream('/stream', youtube);
rotaStream('/ig-stream', instagram);
rotaStream('/x-stream', twitter);
rotaStream('/fb-stream', facebook);
rotaStream('/tt-stream', tiktok);
rotaStream('/xv-stream', xvideos);
rotaStream('/outros-stream', outros);
rotaStream('/arquivo', arquivo);

app.get('/merge', async (req, res) => {
    try {
        await youtube.merge(req, res);
    } catch (err) {
        console.error('[/merge]', err.message);
        if (!res.headersSent) res.status(500).json({ erro: err.message });
    }
});

app.get('/xv-merge', async (req, res) => {
    try {
        await xvideos.merge(req, res);
    } catch (err) {
        console.error('[/xv-merge]', err.message);
        if (!res.headersSent) res.status(500).json({ erro: err.message });
    }
});

const PUBLICOS = new Set([
    'index.html',
    'styles.css',
    'logo.png',
    'favicon.ico',
    'favicon-16x16.png',
    'favicon-32x32.png',
    'apple-touch-icon.png',
    'android-chrome-192x192.png',
    'android-chrome-512x512.png',
    'site.webmanifest',
]);

app.get('/', (_req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/:arquivo', (req, res, next) => {
    if (!PUBLICOS.has(req.params.arquivo)) return next();
    if (req.params.arquivo.endsWith('.webmanifest')) {
        res.type('application/manifest+json');
    }
    res.sendFile(path.join(__dirname, req.params.arquivo));
});

if (!process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`\nServidor rodando em http://localhost:${PORT}\n`);
    });
}

module.exports = app;
