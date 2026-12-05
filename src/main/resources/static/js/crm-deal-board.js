(() => {
    const board = document.querySelector('#crm-board');
    const message = document.querySelector('#crm-board-error');
    const header = document.querySelector('meta[name="_csrf_header"]')?.content;
    const token = document.querySelector('meta[name="_csrf"]')?.content;
    if (!board || !message || !header || !token || !window.Sortable) return;

    const groups = [...board.querySelectorAll('[data-stage-id]')].map(column => new Sortable(column, {
        group: {name: 'crm-deals', put: column.dataset.acceptStage === 'true'},
        sort: false,
        draggable: '.movable',
        animation: 120,
        onEnd: async ({item, from, to, oldIndex}) => {
            if (from === to) return;
            message.hidden = true;
            groups.forEach(group => group.option('disabled', true));
            try {
                const response = await fetch(item.dataset.move, {
                    method: 'POST',
                    headers: {[header]: token},
                    body: new URLSearchParams({stage: to.dataset.stageId, version: item.dataset.version})
                });
                if (response.status === 204) {
                    window.location.reload();
                    return;
                }
                message.textContent = response.status === 409 ? await response.text() : message.dataset.fallback;
            } catch {
                message.textContent = message.dataset.fallback;
            }
            item.remove();
            from.insertBefore(item, from.children[oldIndex] ?? null);
            message.hidden = false;
            groups.forEach(group => group.option('disabled', false));
        }
    }));
})();
