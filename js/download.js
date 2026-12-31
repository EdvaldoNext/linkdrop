window.LinkDrop = window.LinkDrop || {};

let blobAtual = '';

function nomeDoCabecalho(res, fallback) {
    const disp = res.headers.get('Content-Disposition') || '';
    const utf = disp.match(/filename\*=UTF-8''([^;]+)/i);
    if (utf) return decodeURIComponent(utf[1]);
    const simples = disp.match(/filename="?([^"]+)"?/i);
    return (simples && simples[1]) || fallback;
}

function marcarBotao(btn, texto) {
    if (!btn) return '';
    const original = btn.textContent;
    btn.textContent = texto;
    btn.disabled = true;
    return original;
}

function restaurarBotao(btn, original) {
    if (!btn) return;
    btn.textContent = original;
    btn.disabled = false;
}

function mostrarSalvar(blobUrl, nome) {
    const antigo = document.getElementById('salvarBox');
    if (antigo) antigo.remove();

    const box = LinkDrop.el('div', { cls: 'salvar-box' });
    box.id = 'salvarBox';
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = nome;
    link.textContent = 'Salvar arquivo';
    box.appendChild(link);
    document.getElementById('progresso').after(box);
}

async function lerComProgresso(res) {
    const total = Number(res.headers.get('Content-Length')) || 0;
    const tipo = res.headers.get('Content-Type') || 'application/octet-stream';

    if (!res.body) {
        const blob = await res.blob();
        LinkDrop.atualizarProgresso(blob.size, blob.size || total);
        return blob;
    }

    const reader = res.body.getReader();
    const partes = [];
    let recebido = 0;
    let ultimoUi = 0;

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        partes.push(value);
        recebido += value.byteLength;
        const agora = Date.now();
        if (agora - ultimoUi >= 80) {
            ultimoUi = agora;
            LinkDrop.atualizarProgresso(recebido, total);
        }
    }

    LinkDrop.atualizarProgresso(recebido, total || recebido);
    return new Blob(partes, { type: tipo });
}

LinkDrop.baixarDoServidor = async function baixarDoServidor(url, fallbackNome, btn, espera) {
    const textoOriginal = marcarBotao(btn, 'Preparando...');
    LinkDrop.setStatus('');
    LinkDrop.mostrarProgresso(espera || 'Preparando...');
    const antigo = document.getElementById('salvarBox');
    if (antigo) antigo.remove();

    try {
        const res = await fetch(LinkDrop.urlLocal(url));
        if (!res.ok) {
            let msg = `HTTP ${res.status}`;
            try {
                const data = await res.json();
                if (data.erro) msg = data.erro;
            } catch {}
            throw new Error(msg);
        }

        const blob = await lerComProgresso(res);
        if (!blob.size) throw new Error('O servidor devolveu um arquivo vazio.');

        if (blobAtual) URL.revokeObjectURL(blobAtual);
        blobAtual = URL.createObjectURL(blob);
        const nome = nomeDoCabecalho(res, fallbackNome);

        const link = document.createElement('a');
        link.href = blobAtual;
        link.download = nome;
        document.body.appendChild(link);
        link.click();
        link.remove();

        LinkDrop.concluirProgresso(blob.size);
        mostrarSalvar(blobAtual, nome);
        LinkDrop.setStatus('Se o download não começar, clique em Salvar arquivo.');
    } catch (err) {
        LinkDrop.setErro(err.message || 'Não foi possível baixar o arquivo.');
    } finally {
        restaurarBotao(btn, textoOriginal);
    }
};

LinkDrop.baixarYoutubeMerge = function baixarYoutubeMerge(urlMerge, qualidade, btn) {
    return LinkDrop.baixarDoServidor(
        urlMerge,
        `linkdrop-${qualidade}.mp4`,
        btn,
        `Unindo vídeo + áudio (${qualidade})... isso pode levar alguns segundos.`
    );
};

LinkDrop.baixarFormato = function baixarFormato(urlProxy, qualidade, btn) {
    return LinkDrop.baixarDoServidor(
        urlProxy,
        `linkdrop-${qualidade}`,
        btn,
        `Baixando "${qualidade}"...`
    );
};

LinkDrop.baixarArquivoDireto = async function baixarArquivoDireto(url, btn) {
    return LinkDrop.baixarDoServidor(
        `/arquivo?url=${encodeURIComponent(url)}`,
        'arquivo',
        btn || document.getElementById('btnBuscar'),
        'Baixando arquivo...'
    );
};
