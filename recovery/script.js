function getAuthParams() {
    return Object.fromEntries(new URLSearchParams(location.search))
}

const auth = getAuthParams();
