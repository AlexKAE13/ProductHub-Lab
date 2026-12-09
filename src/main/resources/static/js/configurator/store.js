import {planCatalog} from './catalog-file.js';
import {naturalKey} from './selection.js';

export function openCatalog(owner) {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('product-hub-lab/configurator/v1/' + owner, 1);
        request.onupgradeneeded = () => {
            const store = request.result.createObjectStore('models', {keyPath: 'id'});
            store.createIndex('identity', 'identity', {unique: true});
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
}

export function listModels(db) {
    return new Promise((resolve, reject) => {
        const read = db.transaction('models').objectStore('models').getAll();
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
    });
}

export function changeModel(db, model, remove = false) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('models', 'readwrite');
        const store = tx.objectStore('models');
        const get = store.get(model.id);
        let reason;
        get.onsuccess = () => {
            if (get.result?.version !== model.version) {
                reason = 'stale'; tx.abort(); return;
            }
            if (remove) store.delete(model.id);
            else store.put({...model, identity: naturalKey(model), version: (model.version ?? 0) + 1});
        };
        tx.oncomplete = resolve;
        tx.onabort = () => reject(new Error(reason ?? (tx.error?.name === 'ConstraintError' ? 'duplicate' : 'storageError')));
    });
}

// Recheck the approved preview while holding the IndexedDB write transaction.
// A changed classification requires a new confirmation before any card is added.
export function commitCatalog(db, entries, preview) {
    return new Promise((resolve,reject) => {
        const tx = db.transaction('models','readwrite');
        const store = tx.objectStore('models');
        let result;
        const get = store.getAll();
        get.onsuccess = () => {
            const plan = planCatalog(entries,get.result);
            const changed = plan.some((row,i) => row.state !== preview[i]?.state);
            result = {plan,changed,added:0};
            if (changed || plan.some(row => row.state === 'invalid')) return;
            for (const {card,state} of plan) {
                if (state !== 'new') continue;
                store.add({...card,identity:naturalKey(card),version:1});
                result.added++;
            }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(new Error('storageError'));
    });
}
