// The launcher's service worker. It only receives the Mac's push, keeps the Mac's new address for the next open, and shows
// the one visible line iOS requires for every push. It never touches a request: there is no fetch handler.
// The payload (encrypted to this phone's subscription by the Mac) is {"o": "<new https origin>", "s": <origin number>}.
const ORIGIN = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.trycloudflare\.com$/;

function open() {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open("flow", 1);
		req.onupgradeneeded = () => req.result.createObjectStore("kv");
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

async function remember(data) {
	const db = await open();
	try {
		await new Promise((resolve, reject) => {
			const tx = db.transaction("kv", "readwrite");
			const store = tx.objectStore("kv");
			const get = store.get("pairing");
			get.onsuccess = () => {
				const pairing = get.result;
				// An unpaired phone keeps nothing; an origin number that is not newer is ignored.
				if (pairing && data.s > (pairing.originSeq ?? 0)) store.put({ ...pairing, origin: data.o, originSeq: data.s }, "pairing");
			};
			tx.oncomplete = resolve;
			tx.onerror = () => reject(tx.error);
			tx.onabort = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}

async function onPush(event) {
	let data = null;
	try {
		data = event.data ? event.data.json() : null;
	} catch {}
	if (data && typeof data.o === "string" && ORIGIN.test(data.o) && Number.isSafeInteger(data.s)) {
		try {
			await remember(data);
		} catch {}
	}
	await self.registration.showNotification("Flow reconnected", { body: "Open Flow to continue.", tag: "flow-reconnect" });
}

self.addEventListener("push", (event) => event.waitUntil(onPush(event)));
self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(
		self.clients.matchAll({ type: "window" }).then((all) => (all.length > 0 ? all[0].focus() : self.clients.openWindow(self.registration.scope))),
	);
});
