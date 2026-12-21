let handle;
export async function database() {
  if (handle) return handle;
  handle = await new Promise((resolve,reject) => {
    const req=indexedDB.open('igrovoi-stol-v2',1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('settings');req.result.createObjectStore('assets');};
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  }); return handle;
}
export async function get(store,key) {
  const db=await database(); return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
}
export async function put(store,key,value) {return write([{store,key,value}]);}
export async function write(entries) {
  const db=await database();return new Promise((resolve,reject)=>{
    const tx=db.transaction([...new Set(entries.map(e=>e.store))],'readwrite');
    entries.forEach(e=>tx.objectStore(e.store).put(e.value,e.key));
    tx.oncomplete=()=>{resolve();};tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error || new Error('Сохранение прервано.'));
  });
}
