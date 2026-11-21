const host = 'http://192.168.1.15:8000';
const delay = 100000000;
const times = 5;

const loginElem = document.getElementById('login');
const passwordElem = document.getElementById('password');
const agreeElem = document.getElementById('agree');

let verified = null;
let publicKey = null;
let keyPair = null;

const dbReq = new Promise((res, rej) => {
    const req = indexedDB.open('user', 1);
    req.onupgradeneeded = () =>
        req.result.createObjectStore('data');
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
});

async function dbSet(key, value) {
    const db = await dbReq;
    return new Promise((res, rej) => {
        const tx = db.transaction('data', 'readwrite');
        tx.objectStore('data').put(value, key);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
    });
}

async function dbGet(key) {
    const db = await dbReq;
    return new Promise((res, rej) => {
        const tx = db.transaction('data', 'readonly');
        const req = tx.objectStore('data').get(key);
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
    });
} 

async function signSessionKey(keyPair, sessionKey) {
    const buffer = new TextEncoder().encode(sessionKey);
    const signatureBuffer = await crypto.subtle.sign({
        name: 'ECDSA', hash: {name: 'SHA-256'}
    }, keyPair.privateKey, buffer);
    const signatureBytes = new Uint8Array(signatureBuffer);
    return btoa(String.fromCharCode(...signatureBytes));
}

async function generateKeyPair() {
    return await crypto.subtle.generateKey({
        name: 'ECDSA', namedCurve: 'P-256'
    }, false, ['sign', 'verify']);
}

async function exportPublicKey(keyPair) {
    return btoa(String.fromCharCode(...new Uint8Array(
        await crypto.subtle.exportKey('raw', keyPair.publicKey)
    )));
}

function generateSessionKey() {
    return Math.random().toString(36).substring(2, 13);
}

let mode = null;
let qrcode = null;

document.getElementById('student')
.addEventListener('click', async () => {
    if (mode == 'student') return;
    if (!loginElem.value) {
        alert('Укажите логин');
        return;
    }
    if (!passwordElem.value) {
        alert('Укажите пароль');
        return;
    }
    if (!agreeElem.checked) {
        alert('Согласны ли вы с пользовательским соглашением?');
        return;
    }
    fetch(`${host}/verify`, {
        method: 'POST',
        headers: {
            'user-login': loginElem.value,
            'user-password': passwordElem.value,
            'user-public-key': publicKey
        }
    }).then(async res => {
        if (!res.ok) {
            alert(JSON.parse(await res.text()).detail);
            return;
        }
        qrcode = null;
        qrcodeElem.innerHTML = '';
        const scan = new Html5Qrcode('qrcode');
        scan.start(
            {facingMode: 'environment'},
            {}, async (sessionKey) => {
                await scan.stop();
                scan.clear();
                fetch(host, {
                    method: 'POST',
                    headers: {
                        'user-login': loginElem.value,
                        'user-password': passwordElem.value,
                        'user-signature': await signSessionKey(keyPair, sessionKey),
                        'user-public-key': await exportPublicKey(keyPair)
                    },
                    body: sessionKey
                });
            }
        );
    });
    mode = 'student';
});

const qrcodeElem = document.getElementById('qrcode');

let counter = 0;
let isTeacher = false;
document.getElementById('teacher')
.addEventListener('click', () => {
    if (mode == 'teacher') return;
    if (!loginElem.value) {
        alert('Укажите логин');
        return;
    }
    if (!passwordElem.value) {
        alert('Укажите пароль');
        return;
    }
    if (!agreeElem.checked) {
        alert('Согласны ли вы с пользовательским соглашением?');
        return;
    }
    fetch(`${host}/verify`, {
        method: 'POST',
        headers: {
            'user-login': loginElem.value,
            'user-password': passwordElem.value
        }
    }).then(async res => {
        if (!res.ok) {
            alert(JSON.parse(await res.text()).detail);
            return;
        }
        let counter = 0;
        const generate = () => {
            const sessionKey = generateSessionKey();
            fetch(host, {
                method: 'POST',
                headers: {
                    'user-login': loginElem.value,
                    'user-password': passwordElem.value
                },
                body: sessionKey
            });
            if (!qrcode) {
                qrcodeElem.innerHTML = '';
                qrcode = new QRCode('qrcode', {
                    text: sessionKey,
                    colorDark: '#004890'
                });
            } else {
                qrcode.makeCode(sessionKey);
            }
        }
        generate();
        const interval = setInterval(() => {
            if (counter > times - 2 || mode != 'teacher') {
                clearInterval(interval);
                mode = null;
                return;
            }
            generate();
            counter++;
        }, delay);
        mode = 'teacher';
    });
});

(async () => {
    loginElem.value = await dbGet('login') ?? '';
    passwordElem.value = await dbGet('password') ?? '';
    keyPair = await dbGet('keyPair') ?? await generateKeyPair();
    agreeElem.checked = await dbGet('agree') ?? false;
    publicKey = await exportPublicKey(keyPair);
    verified = await dbGet('verified') ?? false;
})();

onbeforeunload = () => {
    dbSet('login', loginElem.value);
    dbSet('password', passwordElem.value);
    dbSet('keyPair', keyPair);
    dbSet('agree', agreeElem.checked);
    dbSet('verified', verified);
}