window.LinkDrop = window.LinkDrop || {};

LinkDrop.SERVIDOR = location.protocol === 'file:' ? 'http://localhost:3000' : '';

LinkDrop.urlLocal = function urlLocal(url) {
    try {
        const parsed = new URL(url, location.href);
        if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
            return parsed.pathname + parsed.search;
        }
        if (url.startsWith('/')) return url;
    } catch {}
    return url;
};

LinkDrop.formatarTamanho = function formatarTamanho(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

LinkDrop.esconderProgresso = function esconderProgresso() {
    const box = document.getElementById('progresso');
    if (!box) return;
    box.hidden = true;
    box.classList.remove('ok', 'indeterminado');
};

LinkDrop.mostrarProgresso = function mostrarProgresso(texto) {
    const box = document.getElementById('progresso');
    const trilha = document.getElementById('progressoTrilha');
    const barra = document.getElementById('progressoBarra');
    box.hidden = false;
    box.classList.remove('ok');
    box.classList.add('indeterminado');
    document.getElementById('progressoTexto').textContent = texto || 'Preparando...';
    document.getElementById('progressoPct').textContent = '';
    barra.style.width = '';
    trilha.removeAttribute('aria-valuenow');
    trilha.setAttribute('aria-valuetext', texto || 'Preparando...');
};

LinkDrop.atualizarProgresso = function atualizarProgresso(recebido, total) {
    const box = document.getElementById('progresso');
    const trilha = document.getElementById('progressoTrilha');
    const barra = document.getElementById('progressoBarra');
    const pctEl = document.getElementById('progressoPct');
    box.hidden = false;
    box.classList.remove('ok');

    if (total > 0) {
        const pct = Math.min(100, Math.round((recebido / total) * 100));
        box.classList.remove('indeterminado');
        barra.style.width = `${pct}%`;
        document.getElementById('progressoTexto').textContent = 'Baixando...';
        pctEl.textContent = `${pct}% · ${LinkDrop.formatarTamanho(recebido)} / ${LinkDrop.formatarTamanho(total)}`;
        trilha.setAttribute('aria-valuenow', String(pct));
        trilha.setAttribute('aria-valuetext', `${pct}%`);
        return;
    }

    box.classList.add('indeterminado');
    barra.style.width = '';
    document.getElementById('progressoTexto').textContent = 'Baixando...';
    pctEl.textContent = LinkDrop.formatarTamanho(recebido);
    trilha.removeAttribute('aria-valuenow');
    trilha.setAttribute('aria-valuetext', `Baixando, ${LinkDrop.formatarTamanho(recebido)}`);
};

LinkDrop.concluirProgresso = function concluirProgresso(tamanho) {
    const box = document.getElementById('progresso');
    const trilha = document.getElementById('progressoTrilha');
    const barra = document.getElementById('progressoBarra');
    box.hidden = false;
    box.classList.remove('indeterminado');
    box.classList.add('ok');
    barra.style.width = '100%';
    document.getElementById('progressoTexto').textContent = 'Download concluído';
    document.getElementById('progressoPct').textContent = tamanho ? LinkDrop.formatarTamanho(tamanho) : '100%';
    trilha.setAttribute('aria-valuenow', '100');
    trilha.setAttribute('aria-valuetext', 'Download concluído');
};

LinkDrop.setStatus = function setStatus(msg) {
    document.getElementById('status').textContent = msg;
    document.getElementById('erro').textContent = '';
};

LinkDrop.setErro = function setErro(msg) {
    document.getElementById('erro').textContent = msg;
    document.getElementById('status').textContent = '';
    LinkDrop.esconderProgresso();
};

LinkDrop.el = function el(tag, { style = '', text = '', html = '', cls = '' } = {}) {
    const e = document.createElement(tag);
    if (style) e.style.cssText = style;
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    else if (text) e.textContent = text;
    return e;
};
