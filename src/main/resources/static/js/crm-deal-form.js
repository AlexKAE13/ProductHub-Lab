(() => {
    const form = document.getElementById('crm-deal-form');
    const company = form.elements.companyId;
    const site = form.elements.siteId;
    const search = document.getElementById('deal-company-search');
    const companyOptions = [...company.options];
    const siteOptions = [...site.options];

    function matchCompanies() {
        const current = company.value;
        const term = search.value.trim().toLocaleLowerCase('ru');
        const visible = companyOptions.filter(option => option.value && option.text.toLocaleLowerCase('ru').includes(term)).slice(0, 20);
        const selected = companyOptions.find(option => current && option.value === current);
        if (selected && !visible.includes(selected)) visible.unshift(selected);
        company.replaceChildren(companyOptions[0], ...visible);
        company.value = current;
    }

    function companySites() {
        const current = site.value;
        const visible = siteOptions.filter(option => option.value && option.dataset.company === company.value);
        site.replaceChildren(siteOptions[0], ...visible);
        site.value = visible.some(option => option.value === current) ? current : '';
        site.disabled = !company.value;
    }

    search.hidden = false;
    form.querySelector('label[for="deal-company-search"]').hidden = false;
    search.addEventListener('input', matchCompanies);
    search.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            company.focus();
        }
    });
    company.addEventListener('change', companySites);
    matchCompanies();
    companySites();
})();
