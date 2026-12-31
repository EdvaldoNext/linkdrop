const express = require('express');
const cors = require('cors');
const path = require('path');

function moduloReserva(nome, err) {
    console.error(`[modulo] ${nome}`, err && err.message ? err.message : err);
    const falha = async (_req, res) => {
        if (res && !res.headersSent) res.status(500).json({ erro: 'Este recurso está indisponível agora.' });
    };
    return {
        combina: () => false,
        info: async () => { throw new Error('Este recurso está indisponível agora.'); },
        stream: falha,
        merge: falha,
    };
}

function carregarYoutube() {
    try { return require('./modulos/youtube'); } catch (err) { return moduloReserva('youtube', err); }
}
function carregarInstagram() {
    try { return require('./modulos/instagram'); } catch (err) { return moduloReserva('instagram', err); }
}
function carregarTwitter() {
    try { return require('./modulos/twitter'); } catch (err) { return moduloReserva('twitter', err); }
}
function carregarFacebook() {
    try { return require('./modulos/facebook'); } catch (err) { return moduloReserva('facebook', err); }
}
function carregarTiktok() {
    try { return require('./modulos/tiktok'); } catch (err) { return moduloReserva('tiktok', err); }
}
function carregarXvideos() {
    try { return require('./modulos/xvideos'); } catch (err) { return moduloReserva('xvideos', err); }
}
function carregarOutros() {
    try { return require('./modulos/outros'); } catch (err) { return moduloReserva('outros', err); }
}
function carregarArquivo() {
    try { return require('./modulos/arquivo'); } catch (err) { return moduloReserva('arquivo', err); }
}

const youtube = carregarYoutube();
const instagram = carregarInstagram();
const twitter = carregarTwitter();
const facebook = carregarFacebook();
const tiktok = carregarTiktok();
const xvideos = carregarXvideos();
const outros = carregarOutros();
const arquivo = carregarArquivo();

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
    res.json({ ok: true });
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
