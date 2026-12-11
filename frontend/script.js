const host = 'https://ulstu.site';
const delay = 3000;
const times = 20;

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
    if (!validateHeader(loginElem.value)) {
        alert('Некорректный логин');
        return;
    }
    if (!validateHeader(passwordElem.value)) {
        alert('Некорректный пароль');
        return;
    }
    if (!agreeElem.checked) {
        alert('Необходимо согласие с пользовательским соглашением');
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
        const body = await res.json();;
        if (!res.ok) {
            if (body.detail == 'Некоректная сессия') {
                alert('Пользователь с таким логином уже авторизован на другом устройстве');
                return;
            }
            alert(body.detail);
            return;
        } else {
            if (body == 'teacher') {
                alert('Нельзя отмечаться с аккаунта преподавателя');
                return;
            }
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
                mode = null;
            }
        );
        mode = null;
    });
});

const qrcodeElem = document.getElementById('qrcode');

let counter = 0;
let isTeacher = false;
document.getElementById('teacher')
.addEventListener('click', () => {
    if (mode == 'teacher') return;
    if (!validateHeader(loginElem.value)) {
        alert('Некорректный логин');
        return;
    }
    if (!validateHeader(passwordElem.value)) {
        alert('Некорректный пароль');
        return;
    }
    if (!agreeElem.checked) {
        alert('Необходимо согласие с пользовательским соглашением');
        return;
    }
    fetch(`${host}/verify`, {
        method: 'POST',
        headers: {
            'user-login': loginElem.value,
            'user-password': passwordElem.value
        }
    }).then(async res => {
        const body = await res.json();;
        if (!res.ok) {
            if (body.detail == 'public_key is null') {
                alert('Нельзя отмечать с аккаунта студента');
            } else {
                alert(body.detail);
            }
            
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
            qrcodeElem.removeAttribute('title');
        }
        generate();
        const interval = setInterval(() => {
            if (counter > times - 2 || mode != 'teacher') {
                clearInterval(interval);
                mode = null;
                fetch(host, {
                    method: 'POST',
                    headers: {
                        'user-login': loginElem.value,
                        'user-password': passwordElem.value
                    },
                    body: 'ulstu'
                });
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

function validateHeader(value) {
    return typeof value === 'string'
        && value.trim().length > 0
        && /^[\x09\x20-\x7E\x80-\xFF]+$/.test(value);
}

document.getElementById('recovery')
.addEventListener('click', () => {
    if (!validateHeader(loginElem.value)) {
        alert('Некорректный логин');
        return;
    }
    if (!validateHeader(passwordElem.value)) {
        alert('Некорректный пароль');
        return;
    }
    if (!agreeElem.checked) {
        alert('Необходимо согласие с пользовательским соглашением');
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
        const body = await res.json();
        if (!res.ok && body.detail != 'Некоректная сессия') {
            alert(body.detail);
            return;
        } else {
            if (body == 'teacher') {
                alert('Нельзя сменить устройство с аккаунта преподавателя');
                return;
            }
        }
        fetch(`${host}/recovery`, {
            method: 'POST',
            headers: {
                'user-login': loginElem.value,
                'user-password': passwordElem.value,
                'user-public-key': publicKey
            }
        }).then(async res => {
            if (res.ok)
                alert('Устройство успешно сменено')
            else
                alert((await res.json()).detail);
        });
    });
});
