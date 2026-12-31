window.LinkDrop = window.LinkDrop || {};

LinkDrop.buscar = async function buscar() {
    const url = document.getElementById('urlInput').value.trim();
    if (!url) {
        LinkDrop.setErro('Cole um link válido.');
        return;
    }

    const btn = document.getElementById('btnBuscar');
    btn.disabled = true;
    btn.textContent = 'Buscando...';
    document.getElementById('resultado').innerHTML = '';
    const salvarBox = document.getElementById('salvarBox');
    if (salvarBox) salvarBox.remove();
    LinkDrop.esconderProgresso();

    try {
        const online = await LinkDrop.verificarServidor();
        LinkDrop.atualizarStatusServidor(online);
        if (!online) {
            LinkDrop.mostrarInstrucoes();
            return;
        }
        const data = await LinkDrop.buscarFormatos(url);
        LinkDrop.renderizarFormatos(data);
        LinkDrop.setStatus('');
    } catch (err) {
        LinkDrop.setErro(err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = 'Buscar';
    }
};

document.getElementById('formBusca').addEventListener('submit', (e) => {
    e.preventDefault();
    LinkDrop.buscar();
});

document.getElementById('urlInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        LinkDrop.buscar();
    }
});

document.getElementById('btnColar').addEventListener('click', async () => {
    try {
        const texto = await navigator.clipboard.readText();
        if (!texto) {
            LinkDrop.setErro('A área de transferência está vazia.');
            return;
        }
        document.getElementById('urlInput').value = texto.trim();
        document.getElementById('urlInput').focus();
        LinkDrop.setStatus('Link colado.');
    } catch {
        LinkDrop.setErro('Não foi possível colar. Use Ctrl+V no campo.');
    }
});

LinkDrop.verificarServidor().then(LinkDrop.atualizarStatusServidor);
