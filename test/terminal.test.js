const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function tracks(ids) {
    const start = Date.UTC(2026, 0, 1);
    return ids.map((id, index) => ({
        id: id,
        name: 'Song ' + id,
        artist: 'Artist ' + id,
        addedAt: new Date(start + (ids.length - index) * 60000).toISOString()
    }));
}

function jsonResponse(body, ok) {
    return {
        ok: ok !== false,
        status: ok === false ? 500 : 200,
        json: async () => body,
        text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
    };
}

function createSpotifyApi(options) {
    const created = [];
    return {
        created: created,
        createController: function (mount, controllerOptions, callback) {
            const listeners = {};
            const player = {
                options: controllerOptions,
                reportedUri: controllerOptions.uri,
                pendingUri: null,
                paused: true,
                destroyed: false,
                sticky: !!(options && options.stickyFirst && created.length === 0),
                orphans: new Set(),
                loads: [],
                listeners: listeners,
                loadUri: function (uri) {
                    this.loads.push(uri);
                    this.pendingUri = uri;
                },
                play: function () {
                    if (this.destroyed) return;
                    if (this.pendingUri && this.reportedUri && this.pendingUri !== this.reportedUri) {
                        this.orphans.add(this.reportedUri);
                    }
                    if (!this.sticky) this.paused = false;
                },
                pause: function () {
                    this.pauses = (this.pauses || 0) + 1;
                    if (this.destroyed || this.sticky) return;
                    this.paused = true;
                },
                destroy: function () {
                    this.destroyed = true;
                    this.paused = true;
                    this.orphans.clear();
                    this.pendingUri = null;
                },
                completeLoad: function () {
                    if (this.destroyed || !this.pendingUri) return;
                    const next = this.pendingUri;
                    if (!this.paused && this.reportedUri && this.reportedUri !== next) {
                        this.orphans.add(this.reportedUri);
                    }
                    this.reportedUri = next;
                    this.pendingUri = null;
                },
                audible: function () {
                    if (this.destroyed) return new Set();
                    const playing = new Set(this.orphans);
                    if (!this.paused && this.reportedUri) playing.add(this.reportedUri);
                    return playing;
                },
                emit: function (data) {
                    if (data.playingURI) this.reportedUri = data.playingURI;
                    if (data.isPaused === true) this.paused = true;
                    if (data.isPaused === false && !this.sticky) this.paused = false;
                    (listeners.playback_update || []).forEach((fn) => fn({ data: data }));
                },
                addListener: function (name, fn) {
                    listeners[name] = listeners[name] || [];
                    listeners[name].push(fn);
                }
            };
            created.push(player);
            if (mount && mount.replaceWith) {
                const frame = mount.ownerDocument.createElement('iframe');
                frame.className = 'spotifyIframe';
                mount.replaceWith(frame);
                player.frame = frame;
            }
            callback(player);
            setTimeout(function () {
                (listeners.ready || []).forEach((fn) => fn());
            }, 0);
        }
    };
}

function audible(page) {
    const playing = new Set();
    page.api.created.forEach((player) => {
        player.audible().forEach((uri) => playing.add(uri));
    });
    return playing;
}

function livePlayer(page) {
    const players = page.api.created.filter((player) => !player.destroyed);
    return players[players.length - 1];
}

function installPageAuth(window, authSettings) {
    let user = null;
    const listeners = [];
    const api = {
        setPersistence() { return Promise.resolve(); },
        signInWithEmailAndPassword() { return Promise.resolve({ user: user }); },
        signOut() {
            user = null;
            listeners.slice().forEach((fn) => fn(null));
            return Promise.resolve();
        },
        get currentUser() { return user; },
        onAuthStateChanged(fn) {
            listeners.push(fn);
            const delay = authSettings.delay == null ? 0 : authSettings.delay;
            setTimeout(() => {
                user = authSettings.user || null;
                fn(user);
            }, delay);
            return function () {
                const index = listeners.indexOf(fn);
                if (index >= 0) listeners.splice(index, 1);
            };
        }
    };
    function auth() { return api; }
    auth.Auth = { Persistence: { LOCAL: 'local' } };
    window.firebase = {
        apps: [],
        initializeApp() {
            const app = { name: '[DEFAULT]' };
            this.apps.push(app);
            return app;
        },
        auth: auth
    };
}

function boot(options) {
    const settings = options || {};
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    const dom = new JSDOM(html, {
        url: 'https://lucaohost.github.io/',
        pretendToBeVisual: true,
        runScripts: 'dangerously'
    });
    const window = dom.window;
    window.matchMedia = (query) => ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent() { return false; }
    });
    window.PointerEvent = class extends window.Event {
        constructor(type, params) {
            super(type, params || {});
            this.clientX = params && params.clientX || 0;
            this.clientY = params && params.clientY || 0;
            this.pointerId = params && params.pointerId || 0;
        }
    };
    const played = settings.played || { tracks: {}, cycle: {}, generation: 1 };
    const fetches = [];
    window.fetch = async (url, request) => {
        const href = String(url);
        const method = (request && request.method) || 'GET';
        fetches.push({
            href: href,
            method: method,
            body: request && request.body,
            headers: request && request.headers
        });
        if (href.includes('changelog.md')) {
            return jsonResponse(settings.changelog || '# Changelog\n\n## 9.9.9 - 2026-01-01\n\n### Added\n- Example item\n');
        }
        if (href.includes('embed/api/token')) {
            return jsonResponse({
                accessToken: 'embed-token',
                accessTokenExpirationTimestampMs: Date.now() + 60 * 60 * 1000
            });
        }
        if (href.includes('/seed_to_playlist/')) {
            const trackId = decodeURIComponent(href.split('/seed_to_playlist/')[1].split('?')[0]).split(':').pop();
            const playlistId = settings.songRadio && settings.songRadio[trackId]
                ? settings.songRadio[trackId]
                : 'radio-' + trackId;
            return jsonResponse({ total: 1, mediaItems: [{ uri: 'spotify:playlist:' + playlistId }] });
        }
        if (href.includes('visitorMusic')) {
            if (settings.persistStack && method === 'PUT' && href.includes('/stack.json')) played.stack = JSON.parse(request.body);
            return jsonResponse(method === 'GET' ? played : null);
        }
        if (href.includes('playedMusic')) {
            const operator = settings.operator || { tracks: {}, cycle: {}, generation: 1 };
            if (settings.persistStack && method === 'PUT' && href.includes('/stack.json')) operator.stack = JSON.parse(request.body);
            return jsonResponse(method === 'GET' ? operator : null);
        }
        return jsonResponse(null);
    };
    if (settings.auth) installPageAuth(window, settings.auth);
    function run(source) {
        const script = window.document.createElement('script');
        script.textContent = source;
        window.document.body.appendChild(script);
    }
    run(fs.readFileSync(path.join(root, 'session.js'), 'utf8'));
    run(fs.readFileSync(path.join(root, 'songs.js'), 'utf8'));
    run(fs.readFileSync(path.join(root, 'scripts.js'), 'utf8'));
    const api = createSpotifyApi(settings);
    window.onSpotifyIframeApiReady(api);
    window.likedCatalog = settings.catalog || tracks(['a', 'b', 'c']);
    return {
        window: window,
        document: window.document,
        api: api,
        fetches: fetches,
        close: function () {
            window.close();
        }
    };
}

async function withPage(options, fn) {
    const page = boot(options);
    try {
        await fn(page);
    } finally {
        page.close();
    }
}

async function runCommand(page, command) {
    await page.window.processCommand(command);
}

function output(page) {
    return page.document.getElementById('output');
}

function commandNames(page) {
    const names = [];
    const cells = output(page).querySelectorAll('.helpItem .commandRun');
    for (let i = 0; i < cells.length; i++) names.push(cells[i].textContent.trim());
    return names;
}

async function hear(page, uri) {
    livePlayer(page).emit({
        isPaused: false,
        isBuffering: false,
        playingURI: uri,
        duration: 180000,
        position: 1000
    });
    await delay(20);
}

async function finishSlowLoad(page, uri) {
    page.api.created.forEach((player) => player.completeLoad());
    const player = livePlayer(page);
    player.emit({
        isPaused: true,
        isBuffering: false,
        playingURI: uri,
        duration: 180000,
        position: 0
    });
    await delay(20);
    player.emit({
        isPaused: false,
        isBuffering: false,
        playingURI: uri,
        duration: 180000,
        position: 500
    });
    await delay(20);
}

test('list plays the next randomized song when the current one ends', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']), played: playedSongs(['a', 'b', 'c']) }, async (page) => {
        await runCommand(page, 'list');
        const before = output(page).querySelectorAll('.musicList .trackRow');
        assert.equal(before[0].classList.contains('is-current'), true);
        await hear(page, 'spotify:track:' + before[0].querySelector('.trackPlay').dataset.trackId);
        livePlayer(page).emit({
            isPaused: true,
            isBuffering: false,
            playingURI: 'spotify:track:' + before[0].querySelector('.trackPlay').dataset.trackId,
            duration: 180000,
            position: 179200
        });
        await delay(500);
        const rows = output(page).querySelectorAll('.musicList .trackRow');
        const nextId = rows[1].querySelector('.trackPlay').dataset.trackId;
        assert.equal(rows[1].classList.contains('is-current'), true);
        assert.equal(output(page).querySelector('.musicList .spotifyHost').dataset.spotifyUri, 'spotify:track:' + nextId);
        await finishSlowLoad(page, 'spotify:track:' + nextId);
        assert.deepEqual([...audible(page)], ['spotify:track:' + nextId]);
    });
});

test('liked plays the next song when the current one ends', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']) }, async (page) => {
        await runCommand(page, 'liked');
        const before = output(page).querySelectorAll('.likedBlock .trackRow');
        const firstId = before[0].querySelector('.trackPlay').dataset.trackId;
        await hear(page, 'spotify:track:' + firstId);
        livePlayer(page).emit({
            isPaused: true,
            isBuffering: false,
            playingURI: 'spotify:track:' + firstId,
            duration: 180000,
            position: 179200
        });
        await delay(500);
        const rows = output(page).querySelectorAll('.likedBlock .trackRow');
        const nextId = rows[1].querySelector('.trackPlay').dataset.trackId;
        assert.equal(rows[1].classList.contains('is-current'), true);
        assert.equal(output(page).querySelector('.likedBlock .spotifyHost').dataset.spotifyUri, 'spotify:track:' + nextId);
        await finishSlowLoad(page, 'spotify:track:' + nextId);
        assert.deepEqual([...audible(page)], ['spotify:track:' + nextId]);
    });
});

test('pausing in the middle of a song does not skip to the next one', async () => {
    for (const command of ['liked', 'list']) {
        await withPage({ catalog: tracks(['a', 'b', 'c']), played: playedSongs(['a', 'b', 'c']) }, async (page) => {
            await runCommand(page, command);
            const block = output(page).querySelector('.trackBlock');
            const first = block.querySelector('.trackPlay').dataset.trackId;
            await hear(page, 'spotify:track:' + first);
            livePlayer(page).emit({
                isPaused: true,
                isBuffering: false,
                playingURI: 'spotify:track:' + first,
                duration: 180000,
                position: 20000
            });
            await delay(500);
            assert.equal(block.querySelector('.trackRow.is-current .trackPlay').dataset.trackId, first);
            const next = block.querySelectorAll('.trackPlay')[1].dataset.trackId;
            assert.equal(audible(page).has('spotify:track:' + next), false);
        });
    }
});

test('a slow song change keeps only the selected song playing', async () => {
    await withPage({ catalog: tracks(['s0', 's1', 's2', 's3', 's4']) }, async (page) => {
        await runCommand(page, 'liked');
        const first = output(page).querySelector('.trackPlay').dataset.trackId;
        await hear(page, 'spotify:track:' + first);
        for (let index = 1; index <= 4; index += 1) {
            const rows = output(page).querySelectorAll('.trackRow');
            const previous = 'spotify:track:' + rows[index - 1].querySelector('.trackPlay').dataset.trackId;
            const button = rows[index].querySelector('.trackPlay');
            const next = 'spotify:track:' + button.dataset.trackId;
            button.click();
            await delay(450);
            assert.equal(button.classList.contains('is-loading'), true, 'selection ' + index + ' shows the loading icon');
            const during = audible(page);
            assert.equal(during.has(previous), false, 'selection ' + index + ' still plays the previous song');
            assert.ok(during.size <= 1, 'selection ' + index + ' plays more than one song while loading');
            await finishSlowLoad(page, next);
            assert.deepEqual([...audible(page)], [next], 'selection ' + index + ' overlaps another song');
        }
    });
});

test('a song that keeps playing after pause is replaced by only the selected song', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']), stickyFirst: true }, async (page) => {
        await runCommand(page, 'list');
        await runCommand(page, 'liked');
        const rows = output(page).querySelectorAll('.likedBlock .trackRow');
        const first = rows[0].querySelector('.trackPlay').dataset.trackId;
        const button = rows[1].querySelector('.trackPlay');
        const next = 'spotify:track:' + button.dataset.trackId;
        await hear(page, 'spotify:track:' + first);
        button.click();
        const stale = {
            isPaused: false,
            isBuffering: false,
            playingURI: 'spotify:track:' + first,
            duration: 180000,
            position: 4000
        };
        page.api.created[0].emit(stale);
        await delay(400);
        page.api.created[0].emit(stale);
        assert.equal(page.api.created.length, 1);
        await delay(3300);
        assert.deepEqual([...audible(page)], [next]);
    });
});

test('the last song stays put when it ends', async () => {
    await withPage({ catalog: tracks(['a', 'b']) }, async (page) => {
        await runCommand(page, 'liked');
        const rows = output(page).querySelectorAll('.trackRow');
        const last = rows[rows.length - 1].querySelector('.trackPlay');
        last.click();
        await finishSlowLoad(page, 'spotify:track:' + last.dataset.trackId);
        livePlayer(page).emit({
            isPaused: true,
            isBuffering: false,
            playingURI: 'spotify:track:' + last.dataset.trackId,
            duration: 180000,
            position: 179500
        });
        await delay(500);
        assert.equal(output(page).querySelector('.trackRow.is-current .trackPlay'), last);
        const playing = [...audible(page)].filter((uri) => uri !== 'spotify:track:' + last.dataset.trackId);
        assert.deepEqual(playing, []);
    });
});

test('list shows stored songs before the liked catalog finishes', async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await withPage({ played: playedSongs(['a', 'b']) }, async (page) => {
        page.window.likedCatalog = null;
        page.window.likedCatalogPromise = gate.then(() => tracks(['a', 'b', 'c', 'd']));
        const pending = runCommand(page, 'list');
        await delay(40);
        const block = output(page).querySelector('.musicList');
        assert.ok(block);
        assert.equal(block.querySelector('.trackCount').textContent, '2/?');
        release();
        await pending;
        await delay(30);
        assert.equal(output(page).querySelector('.musicList .trackCount').textContent, '2/4');
    });
});

test('a slow list and liked command show a loading status', async () => {
    await withPage({ played: playedSongs(['a']) }, async (page) => {
        const original = page.window.fetch;
        let releaseFetch;
        const fetchGate = new Promise((resolve) => { releaseFetch = resolve; });
        page.window.fetch = (url, request) => {
            const href = String(url);
            if (href.includes('visitorMusic') || href.includes('playedMusic')) {
                return fetchGate.then(() => original(url, request));
            }
            return original(url, request);
        };
        const pending = runCommand(page, 'list');
        await delay(80);
        assert.equal(output(page).querySelector('.commandWait'), null);
        await delay(400);
        assert.equal(output(page).querySelector('.commandWait').textContent, 'Loading songs…');
        assert.equal(page.document.body.classList.contains('is-commandLocked'), true);
        releaseFetch();
        await pending;
        assert.equal(output(page).querySelector('.commandWait'), null);
        assert.ok(output(page).querySelector('.musicList'));
        assert.equal(page.document.body.classList.contains('is-commandLocked'), false);

        let releaseLiked;
        const likedGate = new Promise((resolve) => { releaseLiked = resolve; });
        page.window.likedCatalog = null;
        page.window.likedCatalogPromise = likedGate.then(() => tracks(['a', 'b']));
        const liked = runCommand(page, 'liked');
        await delay(450);
        assert.equal(output(page).querySelector('.commandWait').textContent, 'Loading liked songs…');
        releaseLiked();
        await liked;
        assert.equal(output(page).querySelector('.commandWait'), null);
        assert.equal(output(page).querySelectorAll('.likedBlock .trackName').length, 2);
    });
});

test('list shows randomized songs newest first and the playlist count', async () => {
    const catalog = tracks(['a', 'b', 'c']);
    const played = {
        tracks: {
            a: { name: 'Song a', artist: 'Artist a', playedOn: '2026-09-01', seq: 1 },
            c: { name: 'Song c', artist: 'Artist c', playedOn: '2026-09-03', seq: 9 }
        },
        cycle: {},
        generation: 1
    };
    await withPage({ catalog: catalog, played: played }, async (page) => {
        await runCommand(page, 'LIST');
        const block = output(page).querySelector('.musicList');
        assert.equal(block.querySelector('.trackCount').textContent, '2/3');
        const names = [...block.querySelectorAll('.trackName')].map((node) => node.textContent);
        assert.deepEqual(names, ['Song c', 'Song a']);
        assert.equal(block.querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:c');
    });
});

test('list with no randomized songs says none yet', async () => {
    await withPage({ played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        await runCommand(page, 'list');
        assert.match(output(page).textContent, /None yet/);
        assert.equal(output(page).querySelector('.spotifyHost'), null);
    });
});

test('liked shows the 100 newest songs, newest first', async () => {
    const catalog = tracks(Array.from({ length: 105 }, (_, index) => 't' + index));
    catalog.push({ id: 'skip', name: 'Skip me', artist: 'Nobody', addedAt: '' });
    await withPage({ catalog: catalog }, async (page) => {
        await runCommand(page, 'liked');
        const names = [...output(page).querySelectorAll('.trackName')].map((node) => node.textContent);
        assert.equal(names.length, 100);
        assert.equal(names[0], 'Song t0');
        assert.equal(names[99], 'Song t99');
        assert.equal(names.includes('Song t104'), false);
        assert.equal(names.includes('Skip me'), false);
    });
});

test('track titles are shown as text', async () => {
    await withPage({
        catalog: [{ id: 'x', name: '<b>Nope</b>', artist: 'A & B', addedAt: '2026-09-01T00:00:00Z' }]
    }, async (page) => {
        await runCommand(page, 'liked');
        const row = output(page).querySelector('.trackRow');
        assert.equal(row.querySelector('.trackName').textContent, '<b>Nope</b>');
        assert.equal(row.querySelector('.trackArtist').textContent, 'A & B');
        assert.equal(row.querySelector('b'), null);
    });
});

test('clicking a play icon selects that song and the song name does not', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']) }, async (page) => {
        await runCommand(page, 'liked');
        await hear(page, 'spotify:track:a');
        output(page).querySelectorAll('.trackName')[2].click();
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:a');
        assert.equal(output(page).querySelectorAll('.trackRow')[0].classList.contains('is-current'), true);
        output(page).querySelectorAll('.trackPlay')[2].click();
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:c');
        assert.equal(output(page).querySelectorAll('.trackRow')[2].classList.contains('is-current'), true);
        await finishSlowLoad(page, 'spotify:track:c');
        assert.deepEqual([...audible(page)], ['spotify:track:c']);
    });
});

test('dragging a play icon does not start the song', async () => {
    await withPage({ catalog: tracks(['a', 'b']) }, async (page) => {
        await runCommand(page, 'liked');
        await hear(page, 'spotify:track:a');
        const button = output(page).querySelectorAll('.trackPlay')[1];
        const pointer = (type, x) => new page.window.PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            clientX: x,
            clientY: 10
        });
        button.dispatchEvent(pointer('pointerdown', 10));
        page.document.dispatchEvent(pointer('pointermove', 40));
        page.document.dispatchEvent(pointer('pointerup', 40));
        button.click();
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:a');
        assert.equal(output(page).querySelectorAll('.trackRow')[1].classList.contains('is-current'), false);
    });
});

test('another song can start while the previous one is still loading', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']) }, async (page) => {
        await runCommand(page, 'liked');
        await hear(page, 'spotify:track:a');
        const buttons = output(page).querySelectorAll('.trackPlay');
        buttons[1].click();
        await delay(450);
        assert.equal(buttons[1].classList.contains('is-loading'), true);
        buttons[2].click();
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:c');
        assert.equal(page.api.created.length, 1);
        assert.equal(audible(page).has('spotify:track:a'), false);
        await finishSlowLoad(page, 'spotify:track:c');
        assert.deepEqual([...audible(page)], ['spotify:track:c']);
    });
});

test('help says an empty Enter plays music', async () => {
    await withPage({}, async (page) => {
        await delay(30);
        const view = page.document.getElementById('terminal-body');
        Object.defineProperty(view, 'scrollHeight', { configurable: true, get() { return 2000; } });
        view.getBoundingClientRect = () => ({ top: 100 });
        const original = page.window.Element.prototype.getBoundingClientRect;
        page.window.Element.prototype.getBoundingClientRect = function () {
            if (this.querySelector && this.querySelector('.helpGrid')) return { top: 500 - view.scrollTop };
            return original.call(this);
        };
        try {
            await runCommand(page, 'help');
        } finally {
            page.window.Element.prototype.getBoundingClientRect = original;
        }
        assert.equal(view.scrollTop, 400);
        const music = output(page).querySelector('.commandRun[data-command="music"]').closest('.helpItem');
        assert.ok(music);
        assert.match(music.textContent, /Empty Enter plays one/);
    });
});

test('music shows the full loading message before Spotify finishes opening', async () => {
    await withPage({ catalog: tracks(['a']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        const view = page.document.getElementById('terminal-body');
        Object.defineProperty(view, 'scrollHeight', { configurable: true, get() { return 640; } });
        await runCommand(page, 'music');
        const host = output(page).querySelector('.musicPlay .spotifyHost');
        const frame = host.querySelector('iframe');
        assert.equal(host.classList.contains('spotifyPending'), true);
        assert.equal(host.querySelector('.spotifyLoading').textContent, 'Loading Spotify…');
        assert.notEqual(frame && frame.dataset.loaded, '1');
        assert.equal(view.scrollTop, 640);
    });
});

test('the enter key mixes a return arrow with a music note', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const button = html.slice(html.indexOf('data-key="enter"'), html.indexOf('data-key="enter"') + 900);
    assert.match(button, /enterNote/);
    assert.match(button, /<circle /);
    assert.match(button, /Plays music if nothing is typed/);
    const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    assert.match(css, /button\[data-key="enter"\] svg\s*\{[^}]*width:\s*26px/);
});

test('the site icon is a small vector MP4 click wheel', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const svg = fs.readFileSync(path.join(root, 'images', 'favicon.svg'), 'utf8');
    assert.match(html, /images\/favicon\.svg/);
    assert.match(svg, /<svg[\s\S]*viewBox="0 0 64 64"/);
    assert.match(svg, /#22d3ee/);
    assert.equal(svg.includes('#4ade80'), false);
    assert.match(svg, /scale\(\.7\)/);
    assert.match(svg, /<rect x="28\.5"/);
    assert.match(svg, /M14\.8 28\.6/);
    assert.match(svg, /M49\.2 28\.6/);
    assert.match(svg, /<circle /);
    assert.equal(svg.includes('<image'), false);
    assert.ok(Buffer.byteLength(svg) < 1200);
});

test('help lists list and liked and omits clear music', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'help');
        const names = commandNames(page);
        for (const name of ['whoami', 'music', 'list', 'liked', 'changelog', 'clear', 'exit']) {
            assert.equal(names.includes(name), true, name);
        }
        assert.equal(names.includes('clear music'), false);
        assert.equal(names.includes('list music'), false);
    });
});

test('list music is not a command anymore', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'list music');
        assert.match(output(page).textContent, /not found/);
    });
});

test('likely command typos are explained and run automatically', async () => {
    await withPage({ catalog: tracks(['a', 'b']) }, async (page) => {
        await runCommand(page, 'githu');
        assert.match(output(page).textContent, /I think you meant "github"\. Running it/);
        assert.equal(output(page).querySelector('a').href, 'https://github.com/lucaohost');

        output(page).replaceChildren();
        await runCommand(page, 'muisc Song a');
        assert.match(output(page).textContent, /I think you meant "music Song a"\. Running it/);
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:a');

        output(page).replaceChildren();
        await runCommand(page, 'chagnelog');
        assert.match(output(page).textContent, /I think you meant "changelog"\. Running it/);
        assert.ok(output(page).querySelector('.changelogVersion'));
    });
});

test('an ambiguous short typo is not run as a command', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'rmx');
        assert.match(output(page).textContent, /not found/);
        assert.doesNotMatch(output(page).textContent, /I think you meant/);
    });
});

test('an unknown command reports that it was not found', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'definitely-missing');
        assert.match(output(page).textContent, /not found/);
        output(page).replaceChildren();
        await runCommand(page, 'helpdesc');
        assert.match(output(page).textContent, /not found/);
    });
});

test('clear empties the terminal', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'whoami');
        assert.match(output(page).textContent, /Lucas/);
        await runCommand(page, 'clear');
        assert.equal(output(page).textContent.trim(), '');
    });
});

test('changelog renders versions, sections, and items', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'changelog');
        assert.equal(output(page).querySelector('.changelogVersion').textContent, '9.9.9 - 2026-01-01');
        assert.equal(output(page).querySelector('.changelogSection').textContent, 'Added');
        assert.equal(output(page).querySelector('.changelogItem').textContent, 'Example item');
        assert.equal(output(page).querySelector('.changelogVersion').classList.contains('commandMessage'), true);
    });
});

test('the changelog records list playback and single-song changes', () => {
    const changelog = fs.readFileSync(path.join(root, 'changelog.md'), 'utf8');
    const top = changelog.split(/^## /m)[1];
    assert.match(top, /^2\.15\.16 - 2027-01-01/);
    assert.match(top, /list.*right side.*liked.*left.*music song.*bottom/);
    assert.match(top, /login.*left.*clear.*right.*tgif.*bottom/);
    assert.match(changelog, /previous music.*next music.*walk the randomized songs stack.*without removing/);
    assert.match(changelog, /VOL.*highlighted system joke.*volume button is just 4fun.*phone still owns the real volume.*winking/);
    assert.match(changelog, /previous, next and play and pause icons on the click wheel are about 30% smaller again/);
    assert.match(changelog, /play triangle and pause bars in the center still sitting close together/);
    assert.match(changelog, /previous, next and play and pause icons on the click wheel are finally big/);
    assert.match(changelog, /top and bottom outer corners of the MP4 body are square again/);
    assert.match(changelog, /rounded shoulders in the middle/);
    assert.match(changelog, /corners of the MP4 body are now rounded/);
    assert.match(changelog, /twice as large/);
    assert.match(changelog, /dark gray edge under the silver frame/);
    assert.match(changelog, /changelog.*nicely formatted.*same highlight/);
    assert.match(changelog, /Incorrect password.*same highlight/);
    assert.match(changelog, /tgif.*countdown.*inside the same blue highlight/);
    assert.match(changelog, /only when the finger crosses into the next quadrant/);
    assert.match(changelog, /lightly highlighted/);
    assert.match(changelog, /no longer has the green terminal cursor/);
    assert.match(changelog, /MP4 click wheel/);
    assert.match(changelog, /quadrant divisions/);
    assert.match(changelog, /dragging a finger around the outer ring/);
    assert.match(changelog, /more commands.*gone/);
    assert.match(changelog, /MENU.*cycles/);
    assert.match(changelog, /logged@bash/);
    assert.match(changelog, /volume bar/);
    assert.match(changelog, /natural key proportions/);
    assert.match(changelog, /previews randomized songs/);
    assert.match(changelog, /2\.11\.3 - 2026-12-30/);
    assert.match(changelog, /share.*blue LCD/);
    assert.match(changelog, /2\.11\.2 - 2026-12-30/);
    assert.match(changelog, /bottom of the screen stays dark graphite/);
    assert.match(changelog, /more commands/);
    assert.match(changelog, /2\.11\.1 - 2026-12-30/);
    assert.match(changelog, /click wheel/);
    assert.match(changelog, /2\.9\.0 - 2026-10-04/);
    assert.match(changelog, /command name/);
    assert.match(changelog, /snooker icon/);
    assert.match(changelog, /next buttons/);
    assert.match(changelog, /close button/);
    assert.match(changelog, /nothing typed/);
    assert.match(changelog, /music note/);
    assert.match(changelog, /Loading Spotify/);
    assert.match(changelog, /vibrates on each key/);
    assert.match(changelog, /home screen/);
    assert.match(changelog, /newest one at the top/);
    assert.match(changelog, /starts that song's radio/);
    assert.match(changelog, /radio playlist/);
    assert.match(changelog, /similar songs queued/);
    assert.match(changelog, /password is incorrect/);
    assert.match(changelog, /Snooker sign-in says the password is incorrect/);
    assert.match(changelog, /no longer cuts the password short/);
    assert.match(changelog, /nothing typed/);
    assert.match(changelog, /logged@bash/);
    assert.match(changelog, /already playing/);
    assert.match(changelog, /closes the browser tab/);
    assert.match(changelog, /2\.5\.0 - 2026-09-30/);
    assert.match(changelog, /loading status/);
    assert.match(changelog, /skeleton/);
    assert.match(changelog, /without waiting/);
    assert.match(changelog, /visitors' randomized songs/);
    assert.match(changelog, /one color in light mode/);
    assert.match(changelog, /command typos/);
    assert.match(changelog, /clear visitor music/);
    assert.match(changelog, /sharing immediately/);
    assert.match(changelog, /Hidden players/);
    assert.match(changelog, /Only Lucas/);
    assert.match(changelog, /password/i);
    assert.match(changelog, /@lucaohost\.app/);
    assert.match(changelog, /Rádio/);
    assert.match(changelog, /thick green block/);
    assert.match(changelog, /keeps that song going/);
    assert.match(changelog, /remains on screen/);
    assert.match(changelog, /leaves the song that is already playing/);
    assert.match(changelog, /while one is still loading/);
    assert.match(changelog, /round skip button/);
    assert.match(changelog, /holds scrolling and typing/);
    assert.match(changelog, /player already open/);
    assert.match(changelog, /numbered rows that have no song name/);
    assert.match(changelog, /right side of the Spotify player/);
    assert.match(changelog, /`liked` and `list` play the next song/);
    assert.match(changelog, /stops the one already playing/);
    assert.match(changelog, /Dragging or scrolling across Next/);
});

test('music starts a random liked song and remembers it', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        const originalFetch = page.window.fetch;
        const writes = [];
        page.window.fetch = (url, request) => {
            if (request && request.method === 'PUT') {
                writes.push(String(url));
                return new Promise(() => {});
            }
            return originalFetch(url, request);
        };
        await runCommand(page, 'music');
        await delay(20);
        const uri = output(page).querySelector('.spotifyHost').dataset.spotifyUri;
        assert.match(uri, /^spotify:track:(a|b)$/);
        assert.equal(output(page).textContent.includes('Random Liked Song'), true);
        assert.ok(output(page).querySelector('.nextMusic'));
        assert.equal(writes.length, 3);
        assert.ok(writes.some((href) => href.includes('/tracks/')));
        assert.ok(writes.some((href) => href.includes('/cycle/')));
        assert.ok(writes.some((href) => href.includes('/stack.json')));
    });
});

function usePhone(page) {
    page.window.matchMedia = (query) => ({
        matches: String(query).indexOf('768') !== -1,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent() { return false; }
    });
}

function touchEvent(page, type, x, y) {
    const point = { identifier: 1, clientX: x, clientY: y };
    const event = new page.window.Event(type, { bubbles: true, cancelable: true });
    event.touches = type === 'touchend' || type === 'touchcancel' ? [] : [point];
    event.changedTouches = [point];
    return event;
}

async function musicNextButton(page) {
    await runCommand(page, 'music');
    await delay(40);
    const button = output(page).querySelector('.nextMusic');
    assert.ok(button);
    return button;
}

test('Next sits on the right side of the Spotify player', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        for (const command of ['music', 'next music']) {
            output(page).replaceChildren();
            await runCommand(page, command);
            await delay(40);
            const row = output(page).querySelector('.musicPlay');
            const host = row.querySelector('.spotifyHost');
            const rail = row.querySelector('.playRail');
            const button = rail.querySelector('.nextMusic');
            const radio = rail.querySelector('.trackRadio');
            assert.equal(host.nextElementSibling, rail);
            assert.equal(radio.nextElementSibling, button);
            assert.equal(button.parentElement, rail);
        }
        const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
        assert.match(css, /\.musicPlay\s*\{[^}]*display:\s*flex/);
        assert.match(css, /\.musicPlay\s*\{[^}]*flex-direction:\s*row/);
        assert.match(css, /\.musicPlay \.spotifyHost\s*\{[^}]*flex:\s*1/);
        assert.match(css, /\.playRail\s*\{[^}]*flex-direction:\s*column/);
    });
});

test('choosing another song keeps a single player', async () => {
    await withPage({ catalog: tracks(['s0', 's1', 's2', 's3', 's4']) }, async (page) => {
        await runCommand(page, 'liked');
        const first = output(page).querySelector('.trackPlay').dataset.trackId;
        await hear(page, 'spotify:track:' + first);
        for (let index = 1; index <= 4; index += 1) {
            const button = output(page).querySelectorAll('.trackPlay')[index];
            button.click();
            await delay(20);
            assert.equal(page.api.created.length, 1, 'selection ' + index + ' opened another player');
            const live = page.api.created.filter((player) => !player.destroyed);
            assert.equal(live.length, 1, 'selection ' + index + ' left more than one player');
            assert.equal(live[0].loads[live[0].loads.length - 1], 'spotify:track:' + button.dataset.trackId);
            assert.equal(audible(page).has('spotify:track:' + output(page).querySelectorAll('.trackPlay')[index - 1].dataset.trackId), false);
        }
    });
});

test('a tap on Next plays another song', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        const button = await musicNextButton(page);
        button.click();
        await delay(40);
        assert.equal(output(page).querySelectorAll('.spotifyHost').length, 2);
    });
});

test('dragging Next does not play another song', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        const button = await musicNextButton(page);
        const pointer = (type, x) => new page.window.PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            clientX: x,
            clientY: 10
        });
        button.dispatchEvent(pointer('pointerdown', 8));
        page.document.dispatchEvent(pointer('pointermove', 36));
        page.document.dispatchEvent(pointer('pointerup', 36));
        button.click();
        await delay(40);
        assert.equal(output(page).querySelectorAll('.spotifyHost').length, 1);
    });
});

test('a phone tap on Next plays one more song', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        const button = await musicNextButton(page);
        usePhone(page);
        button.dispatchEvent(touchEvent(page, 'touchstart', 12, 12));
        button.dispatchEvent(touchEvent(page, 'touchend', 14, 13));
        button.click();
        await delay(40);
        assert.equal(output(page).querySelectorAll('.spotifyHost').length, 2);
    });
});

test('scrolling across Next on the phone does not play another song', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        const button = await musicNextButton(page);
        usePhone(page);
        button.dispatchEvent(touchEvent(page, 'touchstart', 10, 10));
        page.document.dispatchEvent(touchEvent(page, 'touchmove', 10, 42));
        button.dispatchEvent(touchEvent(page, 'touchend', 10, 42));
        button.click();
        await delay(40);
        assert.equal(output(page).querySelectorAll('.spotifyHost').length, 1);
    });
});

test('letting go after the list scrolls does not play another song', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        const button = await musicNextButton(page);
        usePhone(page);
        button.dispatchEvent(touchEvent(page, 'touchstart', 10, 10));
        page.document.getElementById('terminal-body').scrollTop = 30;
        button.dispatchEvent(touchEvent(page, 'touchend', 10, 12));
        button.click();
        await delay(40);
        assert.equal(output(page).querySelectorAll('.spotifyHost').length, 1);
    });
});

test('Next keeps the play icon scroll gesture', () => {
    const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    assert.match(css, /\.nextMusic,\s*\.trackRadio\s*\{[^}]*touch-action:\s*pan-y/);
    assert.match(css, /\.trackPlay\s*\{[^}]*touch-action:\s*pan-y/);
});

test('tgif tells how long until Friday', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'tgif');
        assert.match(output(page).textContent, /Thank God It's Friday|It's Saturday|It's Sunday/);
        const highlighted = output(page).querySelector('.commandMessage');
        assert.ok(highlighted, 'tgif response is highlighted');
        assert.match(highlighted.textContent, /Thank God It's Friday|It's Saturday|It's Sunday/);
        assert.match(
            highlighted.textContent,
            /\d+d|\d+h|\d+m|\d+s|restart the countdown/,
            'the time left stays inside the tgif highlight'
        );
    });
});

function searchHit(track) {
    return {
        data: {
            searchV2: {
                topResultsV2: {
                    itemsV2: [{
                        item: {
                            __typename: 'TrackResponseWrapper',
                            data: {
                                uri: 'spotify:track:' + track.id,
                                name: track.name,
                                artists: { items: [{ profile: { name: track.artist } }] }
                            }
                        }
                    }]
                }
            }
        }
    };
}

function installSearch(page, track, gate) {
    const original = page.window.fetch;
    page.window.fetch = async (url, request) => {
        const href = String(url);
        if (href.includes('embed/api/token') || href.includes('searchSuggestions')) {
            page.fetches.push({ href: href, method: (request && request.method) || 'GET' });
            if (href.includes('embed/api/token')) {
                return jsonResponse({
                    accessToken: 'token',
                    accessTokenExpirationTimestampMs: Date.now() + 60 * 60 * 1000
                });
            }
            if (gate) await gate;
            return jsonResponse(searchHit(track));
        }
        return original(url, request);
    };
}

function pressEnter(page, value) {
    const input = page.document.getElementById('input');
    if (value !== undefined) {
        if (input.tagName === 'INPUT') input.value = value;
        else {
            input.innerText = value;
            input.textContent = value;
        }
    }
    input.dispatchEvent(new page.window.KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true
    }));
}

test('Next is a round skip control', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        const button = await musicNextButton(page);
        assert.equal(button.getAttribute('aria-label'), 'Next song');
        assert.ok(button.querySelector('svg'));
        assert.equal(button.textContent.trim(), '');
        const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
        assert.match(css, /\.nextMusic,\s*\.trackRadio\s*\{[^}]*border-radius:\s*50%/);
        assert.match(css, /\.nextMusic,\s*\.trackRadio\s*\{[^}]*background:\s*#2c2c2c/);
    });
});

test('music song plays a known liked song without searching', async () => {
    await withPage({ catalog: tracks(['a', 'b']) }, async (page) => {
        await runCommand(page, 'music Song a');
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:a');
        assert.equal(page.fetches.some((entry) => entry.href.includes('searchSuggestions')), false);
        await delay(450);
        assert.equal(output(page).querySelector('.commandWait'), null);
        assert.equal(page.document.body.classList.contains('is-commandLocked'), false);
    });
});

test('music song plays the only liked title that contains the words', async () => {
    const catalog = [{ id: 'rick', name: 'Never Gonna Give You Up', artist: 'Rick Astley', addedAt: '2026-09-01T00:00:00.000Z' }];
    await withPage({ catalog: catalog }, async (page) => {
        await runCommand(page, 'music never gonna');
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:rick');
        assert.equal(page.fetches.some((entry) => entry.href.includes('searchSuggestions')), false);
    });
});

test('music song asks Spotify when more than one liked title matches', async () => {
    const catalog = [
        { id: 'one', name: 'Love Song', artist: 'A', addedAt: '2026-09-02T00:00:00.000Z' },
        { id: 'two', name: 'Love Song', artist: 'B', addedAt: '2026-09-01T00:00:00.000Z' }
    ];
    await withPage({ catalog: catalog }, async (page) => {
        installSearch(page, { id: 'picked', name: 'Love Song', artist: 'C' });
        await runCommand(page, 'music Love Song');
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:picked');
    });
});

test('a repeated song search reuses the Spotify token', async () => {
    await withPage({ catalog: tracks(['a']) }, async (page) => {
        installSearch(page, { id: 'remote', name: 'Remote Song', artist: 'Someone' });
        await runCommand(page, 'music remote one');
        await runCommand(page, 'music remote two');
        assert.equal(page.fetches.filter((entry) => entry.href.includes('embed/api/token')).length, 1);
        assert.equal(page.fetches.filter((entry) => entry.href.includes('searchSuggestions')).length, 2);
    });
});

test('a slow music song search holds scrolling and typing', async () => {
    await withPage({ catalog: tracks(['a', 'b']) }, async (page) => {
        let release;
        const gate = new Promise((resolve) => { release = resolve; });
        installSearch(page, { id: 'remote', name: 'Remote Song', artist: 'Remote Artist' }, gate);
        const pending = runCommand(page, 'music remote song');
        await delay(80);
        assert.equal(output(page).querySelector('.commandWait'), null);
        assert.equal(page.document.body.classList.contains('is-commandLocked'), false);
        await delay(450);
        assert.equal(output(page).querySelector('.commandWait').textContent, 'Searching Spotify…');
        assert.equal(page.document.body.classList.contains('is-commandLocked'), true);
        assert.equal(page.document.getElementById('terminal-body').classList.contains('is-scrollLocked'), true);
        const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
        assert.match(css, /body\.is-commandLocked \.output,[\s\S]*?pointer-events:\s*none/);
        const input = page.document.getElementById('input');
        input.textContent = 'whoami';
        input.innerText = 'whoami';
        pressEnter(page);
        await delay(30);
        assert.equal(output(page).textContent.includes('software engineer'), false);
        release();
        await pending;
        assert.equal(output(page).querySelector('.commandWait'), null);
        assert.equal(page.document.body.classList.contains('is-commandLocked'), false);
        assert.equal(page.document.getElementById('terminal-body').classList.contains('is-scrollLocked'), false);
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:remote');
        input.textContent = 'whoami';
        input.innerText = 'whoami';
        pressEnter(page);
        await delay(30);
        assert.match(output(page).textContent, /Lucas/);
    });
});

test('list drops numbered songs that have no name', async () => {
    const played = {
        tracks: {
            a: { name: 'Song a', artist: 'Artist a', playedOn: '2026-09-01', seq: 2 },
            b: { name: '', artist: '', playedOn: '2026-09-02', seq: 3 },
            '99': { name: '', artist: '', playedOn: '', seq: 5 },
            '105': { name: '', artist: '', playedOn: '', seq: 4 }
        },
        cycle: { '99': 1, a: 1 },
        generation: 1
    };
    await withPage({ catalog: tracks(['a', 'b', 'c']), played: played }, async (page) => {
        page.window.localStorage.setItem('playedPositions', JSON.stringify({ '105': true, '42': true, a: true }));
        await runCommand(page, 'list');
        const names = [...output(page).querySelectorAll('.trackName')].map((node) => node.textContent);
        assert.deepEqual(names, ['Song b', 'Song a']);
        const puts = page.fetches.filter((entry) => entry.method === 'PUT' && /\/tracks\/(99|105|42)\.json/.test(entry.href));
        assert.equal(puts.length, 0);
        assert.equal(page.fetches.some((entry) => entry.method === 'DELETE' && entry.href.includes('/tracks/99.json')), true);
        assert.equal(page.fetches.some((entry) => entry.method === 'DELETE' && entry.href.includes('/tracks/105.json')), true);
    });
});

test('music ignores numbered leftovers when it remembers a song', async () => {
    await withPage({ catalog: tracks(['a', 'b']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        page.window.localStorage.setItem('playedPositions', JSON.stringify({ '99': true, '105': true }));
        await runCommand(page, 'music');
        await delay(30);
        const bad = page.fetches.filter((entry) => entry.method === 'PUT' && /\/tracks\/(99|105)\.json/.test(entry.href));
        assert.equal(bad.length, 0);
        await runCommand(page, 'list');
        const names = [...output(page).querySelectorAll('.musicList .trackName')].map((node) => node.textContent);
        assert.equal(names.some((name) => name === '99' || name === '105'), false);
        assert.equal(names.length, 1);
        assert.match(names[0], /^Song /);
    });
});

test('play from list reuses the open player', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']), played: playedSongs(['a', 'b', 'c']) }, async (page) => {
        await runCommand(page, 'list');
        const first = output(page).querySelector('.trackPlay').dataset.trackId;
        await hear(page, 'spotify:track:' + first);
        const button = output(page).querySelectorAll('.trackPlay')[1];
        button.click();
        assert.equal(page.api.created.length, 1);
        assert.equal(livePlayer(page).destroyed, false);
        assert.equal(livePlayer(page).loads[livePlayer(page).loads.length - 1], 'spotify:track:' + button.dataset.trackId);
        assert.equal(audible(page).has('spotify:track:' + first), false);
    });
});

test('clicking another song while one is still loading keeps the same player', async () => {
    const ids = Array.from({ length: 30 }, (_, index) => 's' + index);
    for (const command of ['list', 'liked']) {
        const options = { catalog: tracks(ids) };
        if (command === 'list') options.played = playedSongs(ids);
        await withPage(options, async (page) => {
            await runCommand(page, command);
            const buttons = () => [...output(page).querySelectorAll('.trackPlay')];
            await hear(page, 'spotify:track:' + buttons()[0].dataset.trackId);
            buttons()[9].click();
            await delay(1200);
            assert.equal(page.api.created.length, 1, command + ' rebuilt the player while the tenth song was loading');
            assert.equal(buttons()[9].classList.contains('is-loading'), true);
            buttons()[29].click();
            await delay(1200);
            const third = buttons()[14];
            third.click();
            const uri = 'spotify:track:' + third.dataset.trackId;
            assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, uri);
            assert.equal(page.api.created.filter((player) => !player.destroyed).length, 1, command);
            await finishSlowLoad(page, uri);
            assert.deepEqual([...audible(page)], [uri]);
        });
    }
});

test('list after music leaves the song that is already playing', async () => {
    const played = playedSongs(['a', 'b', 'c']);
    for (const command of ['music', 'next music']) {
        await withPage({ catalog: tracks(['a']), played: played }, async (page) => {
            await runCommand(page, command);
            await delay(30);
            const musicHost = output(page).querySelector('.musicPlay .spotifyHost');
            const musicUri = musicHost.dataset.spotifyUri;
            await hear(page, musicUri);
            await runCommand(page, 'list');
            const listHost = output(page).querySelector('.musicList .spotifyHost');
            const musicPlayer = page.api.created[0];
            assert.equal(musicHost.dataset.playback, 'playing', command);
            assert.equal(musicPlayer.paused, false, command);
            assert.equal(listHost.dataset.spotifyUri, musicUri, command);
            assert.equal(listHost.hasAttribute('data-autoplay'), false, command);
            assert.equal(page.api.created[1].paused, true, command);
            assert.equal(output(page).querySelector('.musicList .trackRow').classList.contains('is-current'), true);
            musicPlayer.emit({
                isPaused: true,
                isBuffering: false,
                playingURI: musicUri,
                duration: 180000,
                position: 179200
            });
            await delay(500);
            const rows = output(page).querySelectorAll('.musicList .trackRow');
            assert.equal(rows[0].classList.contains('is-current'), true, command);
            assert.equal(rows[1].classList.contains('is-current'), false, command);
            rows[1].querySelector('.trackPlay').click();
            const picked = 'spotify:track:' + rows[1].querySelector('.trackPlay').dataset.trackId;
            await finishSlowLoad(page, picked);
            assert.deepEqual([...audible(page)], [picked], command);
            livePlayer(page).emit({
                isPaused: true,
                isBuffering: false,
                playingURI: picked,
                duration: 180000,
                position: 179200
            });
            await delay(500);
            const nextId = output(page).querySelectorAll('.musicList .trackPlay')[2].dataset.trackId;
            assert.equal(output(page).querySelector('.musicList .trackRow.is-current .trackPlay').dataset.trackId, nextId, command);
            assert.equal(listHost.dataset.spotifyUri, 'spotify:track:' + nextId, command);
        });
    }
});

test('list starts the first song only when the current song is outside the stack', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']), played: playedSongs(['a', 'b', 'c']) }, async (page) => {
        await runCommand(page, 'list');
        assert.equal(output(page).querySelector('.musicList .spotifyHost').dataset.autoplay, '1');
    });
    await withPage({
        catalog: tracks(['a']),
        played: {
            tracks: {
                b: { name: 'Song b', artist: 'Artist b', playedOn: '2026-09-02', seq: 9 },
                a: { name: 'Song a', artist: 'Artist a', playedOn: '2026-09-01', seq: 1 }
            },
            cycle: {},
            generation: 1
        }
    }, async (page) => {
        await runCommand(page, 'music');
        await delay(30);
        await hear(page, output(page).querySelector('.musicPlay .spotifyHost').dataset.spotifyUri);
        await runCommand(page, 'list');
        const listHost = output(page).querySelector('.musicList .spotifyHost');
        assert.equal(listHost.dataset.spotifyUri, 'spotify:track:a');
        assert.equal(listHost.hasAttribute('data-autoplay'), false);
        assert.equal(page.api.created[0].paused, false);
    });
});

test('liked still starts its first song after music', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']), played: playedSongs(['a', 'b', 'c']) }, async (page) => {
        await runCommand(page, 'music');
        await delay(30);
        await hear(page, output(page).querySelector('.musicPlay .spotifyHost').dataset.spotifyUri);
        await runCommand(page, 'liked');
        await delay(30);
        const likedHost = output(page).querySelector('.likedBlock .spotifyHost');
        assert.equal(likedHost.dataset.autoplay, '1');
        assert.equal(likedHost.dataset.spotifyUri, 'spotify:track:a');
        assert.equal(page.api.created[0].paused, true);
        assert.equal(livePlayer(page).paused, false);
    });
});

test('a list song stays playing when earlier music players are still reporting', async () => {
    const played = playedSongs(['c', 'b', 'a']);
    await withPage({ catalog: tracks(['c']), played: played }, async (page) => {
        await runCommand(page, 'music');
        await runCommand(page, 'next music');
        await runCommand(page, 'next music');
        await delay(30);
        const musicHosts = [...output(page).querySelectorAll('.musicPlay .spotifyHost')];
        assert.equal(musicHosts.length, 3);
        await hear(page, musicHosts[musicHosts.length - 1].dataset.spotifyUri);
        await runCommand(page, 'list');
        const listHost = output(page).querySelector('.musicList .spotifyHost');
        assert.equal(listHost.classList.contains('is-pinned'), true);
        assert.equal(listHost.hasAttribute('data-autoplay'), false);
        const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
        assert.match(css, /\.spotifyHost\.is-pinned\s*\{[^}]*position:\s*sticky/);
        const rows = [...output(page).querySelectorAll('.musicList .trackRow')];
        const button = rows[1].querySelector('.trackPlay');
        const picked = 'spotify:track:' + button.dataset.trackId;
        const previous = listHost.dataset.spotifyUri;
        button.click();
        const listPlayer = livePlayer(page);
        const pauses = listPlayer.pauses || 0;
        listPlayer.emit({
            isPaused: false,
            isBuffering: false,
            playingURI: previous,
            duration: 180000,
            position: 2000
        });
        assert.equal(listPlayer.pauses || 0, pauses);
        page.api.created.slice(0, 3).forEach((player) => {
            player.emit({
                isPaused: false,
                isBuffering: false,
                playingURI: 'spotify:track:c',
                duration: 180000,
                position: 2000
            });
        });
        await finishSlowLoad(page, picked);
        page.api.created[0].emit({
            isPaused: false,
            isBuffering: false,
            playingURI: 'spotify:track:c',
            duration: 180000,
            position: 3000
        });
        await delay(50);
        assert.equal(listPlayer.paused, false);
        assert.equal(listPlayer.reportedUri, picked);
        page.api.created.slice(0, 3).forEach((player, index) => {
            assert.equal(player.paused, true, 'music player ' + index);
        });
        assert.equal(audible(page).has(picked), true);
    });
});

test('a play tap loads that song once while the player stays put', async () => {
    const ids = Array.from({ length: 30 }, (_, index) => 's' + index);
    for (const command of ['list', 'liked']) {
        const options = { catalog: tracks(ids) };
        if (command === 'list') options.played = playedSongs(ids);
        await withPage(options, async (page) => {
            await runCommand(page, command);
            const host = output(page).querySelector('.spotifyHost');
            assert.equal(host.classList.contains('is-pinned'), true, command);
            const buttons = () => [...output(page).querySelectorAll('.trackPlay')];
            await hear(page, 'spotify:track:' + buttons()[0].dataset.trackId);
            buttons()[9].click();
            await delay(2500);
            const tenth = 'spotify:track:' + buttons()[9].dataset.trackId;
            assert.equal(livePlayer(page).loads.filter((uri) => uri === tenth).length, 1, command);
            buttons()[29].click();
            await delay(2500);
            const later = 'spotify:track:' + buttons()[29].dataset.trackId;
            assert.equal(livePlayer(page).loads.filter((uri) => uri === later).length, 1, command);
            assert.equal(page.api.created.filter((player) => !player.destroyed).length, 1, command);
            assert.equal(host.classList.contains('is-pinned'), true, command);
        });
    }
});

function playedSongs(ids) {
    const tracks = {};
    ids.forEach((id, index) => {
        tracks[id] = {
            name: 'Song ' + id,
            artist: 'Artist ' + id,
            playedOn: '2026-09-0' + (index + 1),
            seq: ids.length - index
        };
    });
    return { tracks: tracks, cycle: {}, generation: 1 };
}

test('login asks for the password and does not offer a user list', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'login');
        assert.match(output(page).textContent, /Type the password for lucas@lucaohost\.app/);
        assert.equal(output(page).querySelector('.loginUser'), null);
        await runCommand(page, 'bola');
        await delay(20);
        assert.match(output(page).textContent, /Auth indisponível/);
        assert.equal(output(page).textContent.includes('bola'), false);
    });
});

test('a wrong terminal password says it is incorrect and does not describe its shape', async () => {
    await withPage({}, async (page) => {
        function auth() {
            return {
                setPersistence() { return Promise.resolve(); },
                signInWithEmailAndPassword() {
                    const error = new Error('The password is invalid or the user does not have a password.');
                    error.code = 'auth/wrong-password';
                    return Promise.reject(error);
                },
                currentUser: null
            };
        }
        auth.Auth = { Persistence: { LOCAL: 'local' } };
        page.window.firebase = {
            apps: [{ name: '[DEFAULT]' }],
            initializeApp() { return {}; },
            auth: auth
        };
        await runCommand(page, 'login');
        await runCommand(page, 'no');
        await delay(20);
        assert.equal(output(page).lastElementChild.textContent, 'Incorrect password.');
        assert.equal(output(page).lastElementChild.querySelector('.commandMessage').textContent, 'Incorrect password.');
        await runCommand(page, 'login');
        await runCommand(page, 'bola');
        await delay(20);
        assert.equal(output(page).lastElementChild.textContent, 'Incorrect password.');
        assert.equal(output(page).textContent.includes('bola'), false);
        assert.doesNotMatch(output(page).textContent, /4 letras|quatro|dígito|digito/i);
    });
});

test('a successful terminal login ends at the account name without a period', async () => {
    await withPage({}, async (page) => {
        page.window.SiteSession.isOperator = function () { return false; };
        page.window.SiteSession.signIn = function () { return Promise.resolve(); };
        await runCommand(page, 'login');
        await runCommand(page, 'bola');
        await delay(20);
        assert.equal(output(page).lastElementChild.textContent, 'Signed in as lucas@lucaohost.app');
    });
});

test('the prompt says logged while that session is active', async () => {
    await withPage({}, async (page) => {
        page.window.SiteSession.isOperator = function () { return true; };
        page.window.syncTerminalIdentity();
        assert.match(page.document.querySelector('.input-line .path').textContent, /logged@bash/);
        assert.match(page.document.querySelector('.terminal-title').textContent, /logged@bash/);
    });
});

test('a visitor stores music apart from Lucas and cannot clear his list', async () => {
    await withPage({ catalog: tracks(['a']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        await runCommand(page, 'music');
        await delay(20);
        assert.ok(page.fetches.some((entry) => entry.method === 'PUT' && entry.href.includes('visitorMusic/tracks/')));
        assert.equal(page.fetches.some((entry) => entry.href.includes('playedMusic')), false);
        const rail = output(page).querySelector('.playRail');
        const radio = rail.querySelector('.trackRadio');
        assert.equal(radio.getAttribute('aria-label'), 'Radio');
        assert.equal(radio.nextElementSibling.classList.contains('nextMusic'), true);
        assert.equal(await radioHref(page), songRadioHref('a', 'radio-a'));
        page.fetches.length = 0;
        await runCommand(page, 'clear music');
        assert.equal(output(page).lastElementChild.textContent, 'Only Lucas can clear the previews randomized songs.Use login.');
        await runCommand(page, 'clear visitor music');
        assert.equal(page.fetches.some((entry) => entry.method === 'DELETE'), false);
    });
});

test('Lucas can clear his randomized list and the visitor list separately', async () => {
    await withPage({ catalog: tracks(['a']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        page.window.SiteSession.isOperator = function () { return true; };
        await runCommand(page, 'music');
        await delay(20);
        assert.ok(page.fetches.some((entry) => entry.method === 'PUT' && entry.href.includes('playedMusic/tracks/')));
        assert.equal(page.fetches.some((entry) => entry.href.includes('visitorMusic')), false);
        await runCommand(page, 'clear music');
        assert.ok(page.fetches.some((entry) => entry.method === 'DELETE' && entry.href.includes('playedMusic.json')));
        assert.match(output(page).textContent, /Previews randomized songs cleared/);
        page.fetches.length = 0;
        await runCommand(page, 'clear visitor music');
        assert.ok(page.fetches.some((entry) => entry.method === 'DELETE' && entry.href.includes('visitorMusic.json')));
        assert.equal(page.fetches.some((entry) => entry.href.includes('playedMusic')), false);
        assert.match(output(page).textContent, /Visitor previews randomized songs cleared/);
    });
});

test('clear visitor music sends Lucas Firebase token', async () => {
    await withPage({}, async (page) => {
        page.window.SiteSession.isOperator = function () { return true; };
        page.window.SiteSession.idToken = function () { return Promise.resolve('lucas-token'); };
        await runCommand(page, 'clear visitor music');
        const deleted = page.fetches.find((entry) => entry.method === 'DELETE' && entry.href.includes('visitorMusic.json'));
        assert.ok(deleted);
        assert.match(deleted.href, /[?&]auth=lucas-token/);
        assert.equal(page.fetches.some((entry) => entry.method === 'DELETE' && entry.href.includes('playedMusic')), false);
        assert.match(output(page).textContent, /Visitor previews randomized songs cleared/);
    });
});

test('social links stay closed when the touch turns into a drag', async () => {
    await withPage({}, async (page) => {
        usePhone(page);
        await runCommand(page, 'social');
        const link = output(page).querySelector('.socialLink');
        assert.equal(output(page).querySelectorAll('.socialLink').length, 4);
        assert.equal(output(page).querySelector('table'), null);
        let opened = 0;
        page.window.open = function () { opened += 1; };
        link.dispatchEvent(touchEvent(page, 'touchstart', 20, 20));
        page.document.dispatchEvent(touchEvent(page, 'touchmove', 20, 80));
        link.dispatchEvent(touchEvent(page, 'touchend', 20, 80));
        assert.equal(opened, 0);
        link.dispatchEvent(touchEvent(page, 'touchstart', 20, 20));
        link.dispatchEvent(touchEvent(page, 'touchend', 22, 22));
        assert.equal(opened, 1);
    });
});

test('the desktop caret is a thick green block', () => {
    const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    assert.match(css, /@media \(min-width: 769px\)\s*\{[^}]*\.block-caret\s*\{[^}]*width:\s*0\.55ch;[^}]*background:\s*#4CAF50/s);
});

function songRadioHref(trackId, playlistId, medium) {
    return 'https://open.spotify.com/track/' + trackId
        + '?go=1&utm_source=embed_player_p&utm_medium=' + (medium || 'desktop')
        + '&play=true&context=' + encodeURIComponent('spotify:playlist:' + playlistId);
}

async function radioHref(page) {
    const radio = output(page).querySelector('.trackRadio');
    for (let i = 0; i < 20; i++) {
        const href = radio.getAttribute('href') || '';
        if (href.indexOf('https://open.spotify.com/track/') === 0) return href;
        await delay(10);
    }
    return radio.getAttribute('href');
}

test('the radio link opens the song radio playlist Spotify returns for that track', async () => {
    const trackId = '352FuGmGJClPjojSYjNrXG';
    const playlistId = '37i9dQZF1E8RSu251xkcZc';
    await withPage({
        catalog: tracks([trackId]),
        played: { tracks: {}, cycle: {}, generation: 1 },
        songRadio: { [trackId]: playlistId }
    }, async (page) => {
        await runCommand(page, 'music');
        const href = await radioHref(page);
        assert.equal(href, songRadioHref(trackId, playlistId));
        assert.equal(href.includes('/station/'), false);
        assert.match(href, /[?&]go=1/);
        assert.match(href, /[?&]play=true/);
        const lookup = page.fetches.find((entry) => entry.href.includes('/seed_to_playlist/'));
        assert.ok(lookup);
        assert.match(decodeURIComponent(lookup.href), new RegExp('spotify:track:' + trackId));
        const authorization = lookup.headers.Authorization || lookup.headers.authorization;
        assert.equal(authorization, 'Bearer embed-token');
    });
});

test('the radio link on a phone uses the mobile handoff', async () => {
    await withPage({ catalog: tracks(['a']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        usePhone(page);
        await runCommand(page, 'music');
        assert.equal(await radioHref(page), songRadioHref('a', 'radio-a', 'mobile'));
    });
});

test('the radio link follows the song now in the player', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']) }, async (page) => {
        await runCommand(page, 'liked');
        const buttons = () => output(page).querySelectorAll('.trackPlay');
        assert.equal(await radioHref(page), songRadioHref(buttons()[0].dataset.trackId, 'radio-' + buttons()[0].dataset.trackId));
        buttons()[1].click();
        assert.equal(await radioHref(page), songRadioHref(buttons()[1].dataset.trackId, 'radio-' + buttons()[1].dataset.trackId));
    });
});

test('enter with nothing typed plays music for a visitor', async () => {
    await withPage({ catalog: tracks(['a']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        pressEnter(page, '');
        await delay(40);
        pressEnter(page, '   ');
        await delay(40);
        const lines = [...output(page).children].filter((line) => line.querySelector('.path'));
        assert.equal(lines.length, 2);
        lines.forEach((line) => {
            assert.equal(line.querySelector('.path').textContent, 'lucaohost@bash:~$');
            assert.match(line.textContent, /music/);
        });
        assert.equal(output(page).querySelectorAll('.spotifyHost').length, 2);
        assert.ok(page.fetches.some((entry) => entry.method === 'PUT' && entry.href.includes('visitorMusic/tracks/')));
        assert.equal(page.fetches.some((entry) => entry.method === 'PUT' && entry.href.includes('playedMusic')), false);
        assert.match(page.document.querySelector('.input-line .path').textContent, /lucaohost@bash/);
        page.document.getElementById('input').dispatchEvent(new page.window.KeyboardEvent('keydown', {
            key: 'ArrowUp',
            bubbles: true,
            cancelable: true
        }));
        assert.equal(page.document.getElementById('input').textContent, 'music');
    });
});

test('enter with nothing typed plays music for Lucas', async () => {
    await withPage({ catalog: tracks(['a']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        page.window.SiteSession.isOperator = function () { return true; };
        page.window.syncTerminalIdentity();
        pressEnter(page, '');
        await delay(40);
        const lines = [...output(page).children];
        assert.equal(lines[0].querySelector('.path').textContent, 'logged@bash:~$');
        assert.match(lines[0].textContent, /music/);
        assert.ok(output(page).querySelector('.spotifyHost'));
        pressEnter(page, 'whoami');
        await delay(20);
        assert.match(output(page).textContent, /whoami/);
        assert.match(page.document.querySelector('.input-line .path').textContent, /logged@bash/);
        assert.ok(page.fetches.some((entry) => entry.method === 'PUT' && entry.href.includes('playedMusic/tracks/')));
        assert.equal(page.fetches.some((entry) => entry.href.includes('visitorMusic')), false);
    });
});

test('exit closes the tab instead of a blank page', async () => {
    await withPage({}, async (page) => {
        const calls = [];
        page.window.close = function () { calls.push('close'); };
        page.window.opener = null;
        const before = page.window.location.href;
        await runCommand(page, 'exit');
        await delay(20);
        assert.deepEqual(calls, ['close']);
        assert.equal(page.window.location.href, before);
        assert.equal(page.window.location.href.includes('about:blank'), false);
    });
});

test('list reads the stack from the top down', async () => {
    await withPage({
        catalog: tracks(['a', 'b', 'c']),
        played: {
            tracks: {
                a: { name: 'Song a', artist: 'Artist a', playedOn: '2026-09-01', seq: 50 },
                b: { name: 'Song b', artist: 'Artist b', playedOn: '2026-09-02', seq: 1 },
                c: { name: 'Song c', artist: 'Artist c', playedOn: '2026-09-03', seq: 9 }
            },
            stack: ['b', 'c', 'a'],
            cycle: {},
            generation: 1
        }
    }, async (page) => {
        await runCommand(page, 'list');
        const names = [...output(page).querySelectorAll('.musicList .trackName')].map((node) => node.textContent);
        assert.deepEqual(names, ['Song b', 'Song c', 'Song a']);
        assert.equal(output(page).querySelector('.musicList .spotifyHost').dataset.spotifyUri, 'spotify:track:b');
    });
});

test('previous and next music walk the randomized stack without consuming it', async () => {
    await withPage({
        catalog: tracks(['a', 'b', 'c', 'd']),
        played: {
            tracks: {
                a: { name: 'Song a', artist: 'Artist a', playedOn: '2026-09-01', seq: 50 },
                b: { name: 'Song b', artist: 'Artist b', playedOn: '2026-09-02', seq: 1 },
                c: { name: 'Song c', artist: 'Artist c', playedOn: '2026-09-03', seq: 9 }
            },
            stack: ['b', 'c', 'a'],
            cycle: { b: 1, c: 1, a: 1 },
            generation: 1
        }
    }, async (page) => {
        const lastUri = () => {
            const hosts = [...output(page).querySelectorAll('.spotifyHost')];
            return hosts[hosts.length - 1].dataset.spotifyUri;
        };
        const listNames = () => {
            const lists = [...output(page).querySelectorAll('.musicList')];
            return [...lists[lists.length - 1].querySelectorAll('.trackName')].map((node) => node.textContent);
        };

        await runCommand(page, 'previous music');
        await delay(30);
        assert.match(output(page).textContent, /Previous Song/); assert.doesNotMatch(output(page).textContent, /Previous Song:/);
        assert.equal(lastUri(), 'spotify:track:b');
        assert.equal(page.fetches.some((entry) => entry.method === 'PUT' && entry.href.includes('visitorMusic/stack.json')), false);

        await runCommand(page, 'list');
        assert.deepEqual(listNames(), ['Song b', 'Song c', 'Song a']);

        await runCommand(page, 'previous music');
        assert.equal(lastUri(), 'spotify:track:c');
        await runCommand(page, 'list');
        assert.deepEqual(listNames(), ['Song b', 'Song c', 'Song a']);
        assert.equal(lastUri(), 'spotify:track:b');
        const listHosts = [...output(page).querySelectorAll('.musicList .spotifyHost')];
        assert.equal(listHosts[listHosts.length - 1].hasAttribute('data-autoplay'), false);
        const lists = [...output(page).querySelectorAll('.musicList')];
        assert.equal(lists[lists.length - 1].querySelector('.trackRow.is-current .trackName').textContent, 'Song c');

        await runCommand(page, 'previous music');
        assert.equal(lastUri(), 'spotify:track:a');
        await runCommand(page, 'previous music');
        assert.match(output(page).textContent, /No previous song yet\./);
        assert.equal(lastUri(), 'spotify:track:a');

        await runCommand(page, 'next music');
        assert.equal(lastUri(), 'spotify:track:c');
        await runCommand(page, 'next music');
        assert.equal(lastUri(), 'spotify:track:b');

        await runCommand(page, 'next music');
        await delay(30);
        assert.equal(lastUri(), 'spotify:track:d');
        await runCommand(page, 'list');
        assert.deepEqual(listNames(), ['Song d', 'Song b', 'Song c', 'Song a']);
        await runCommand(page, 'previous music');
        assert.equal(lastUri(), 'spotify:track:b');
        await runCommand(page, 'next music');
        assert.equal(lastUri(), 'spotify:track:d');
    });
});

test('music saves the new song only on the signed-out list and puts it on top', async () => {
    await withPage({
        catalog: tracks(['a', 'b']),
        played: {
            tracks: {
                b: { name: 'Song b', artist: 'Artist b', playedOn: '2026-09-01', seq: 5 }
            },
            cycle: { b: 1 },
            stack: ['b'],
            generation: 1
        }
    }, async (page) => {
        page.window.localStorage.setItem('playedPositions', JSON.stringify({ z: true }));
        page.window.localStorage.setItem('playedPositions:lucas', JSON.stringify({ z: true }));
        await runCommand(page, 'music');
        await delay(30);
        assert.equal(page.fetches.some((entry) => entry.href.includes('playedMusic')), false);
        assert.equal(page.fetches.some((entry) => entry.href.includes('/tracks/z.json')), false);
        const trackPut = page.fetches.find((entry) => entry.method === 'PUT' && entry.href.includes('visitorMusic/tracks/'));
        assert.ok(trackPut);
        const record = JSON.parse(trackPut.body);
        assert.equal(record.seq > 5, true);
        const playedId = trackPut.href.split('/tracks/')[1].split('.json')[0];
        const stackPut = page.fetches.find((entry) => entry.method === 'PUT' && entry.href.includes('visitorMusic/stack.json'));
        assert.ok(stackPut);
        assert.equal(JSON.parse(stackPut.body)[0], playedId);
        await runCommand(page, 'list');
        assert.equal(output(page).querySelector('.musicList .trackName').textContent, 'Song ' + playedId);
    });
});

test('a saved Lucas session is used before music chooses a list', async () => {
    await withPage({
        auth: { user: { email: 'lucas@lucaohost.app' }, delay: 40 },
        catalog: tracks(['a']),
        played: { tracks: {}, cycle: {}, generation: 1 }
    }, async (page) => {
        assert.match(page.document.querySelector('.input-line .path').textContent, /lucaohost@bash/);
        const pending = runCommand(page, 'music');
        await delay(10);
        assert.equal(page.fetches.some((entry) => entry.href.includes('visitorMusic') || entry.href.includes('playedMusic')), false);
        await pending;
        await delay(20);
        assert.ok(page.fetches.some((entry) => entry.method === 'PUT' && entry.href.includes('playedMusic/tracks/')));
        assert.equal(page.fetches.some((entry) => entry.href.includes('visitorMusic')), false);
        assert.match(page.document.querySelector('.input-line .path').textContent, /logged@bash/);
        assert.match(page.document.querySelector('.terminal-title').textContent, /logged@bash/);
    });
});

test('a signed-out list does not show Lucas songs', async () => {
    await withPage({
        catalog: tracks(['a']),
        played: {
            tracks: { a: { name: 'Song a', artist: 'Artist a', playedOn: '2026-09-01', seq: 2 } },
            stack: ['a'],
            cycle: {},
            generation: 1
        },
        operator: {
            tracks: { z: { name: 'Lucas only', artist: 'Lucas', playedOn: '2026-09-02', seq: 9 } },
            stack: ['z'],
            cycle: {},
            generation: 1
        }
    }, async (page) => {
        await runCommand(page, 'list');
        const names = [...output(page).querySelectorAll('.trackName')].map((node) => node.textContent);
        assert.deepEqual(names, ['Song a']);
        assert.equal(page.fetches.some((entry) => entry.href.includes('playedMusic')), false);
    });
});

test('the on-screen keyboard vibrates on each key', async () => {
    await withPage({}, async (page) => {
        usePhone(page);
        page.window.installMobileInput();
        const pulses = [];
        page.window.navigator.vibrate = function (value) {
            pulses.push(value);
            return true;
        };
        page.document.querySelector('#mobile-keyboard button[data-key="a"]').click();
        assert.equal(page.document.getElementById('input').value, 'a');
        assert.equal(pulses[0], 15);
    });
});

test('share shows the site card and shares the address', async () => {
    await withPage({}, async (page) => {
        const shares = [];
        page.window.navigator.share = function (payload) {
            shares.push(payload);
            return Promise.resolve();
        };
        await runCommand(page, 'share');
        const button = output(page).querySelector('.shareButton');
        assert.equal(button.getAttribute('style'), null);
        assert.equal(button.querySelector('.shareTitle').textContent, 'Share this site');
        assert.equal(button.querySelector('.shareUrl').textContent, 'lucaohost.github.io');
        assert.equal(shares[0].url, 'https://lucaohost.github.io');
        const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
        assert.match(css, /\.shareButton\s*\{[^}]*border-left:\s*3px solid #4CAF50/);
    });
});

test('install asks the browser to add the site, and explains it on an iPhone', async () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const manifest = fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8');
    const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    assert.match(html, /manifest\.webmanifest/);
    assert.match(html, /term-install/);
    assert.match(manifest, /favicon\.svg/);
    assert.match(manifest, /"display": "standalone"/);
    assert.match(worker, /addEventListener\('fetch'/);
    await withPage({}, async (page) => {
        await runCommand(page, 'help');
        assert.equal(commandNames(page).includes('install'), true);
        output(page).replaceChildren();
        let prompted = 0;
        const event = new page.window.Event('beforeinstallprompt', { bubbles: true, cancelable: true });
        event.prompt = function () {
            prompted += 1;
            return Promise.resolve();
        };
        event.userChoice = Promise.resolve({ outcome: 'accepted' });
        page.window.dispatchEvent(event);
        await runCommand(page, 'install');
        assert.equal(prompted, 1);
        assert.match(output(page).textContent, /Added to your home screen/);
        output(page).replaceChildren();
        Object.defineProperty(page.window.navigator, 'userAgent', {
            configurable: true,
            value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'
        });
        await runCommand(page, 'install');
        assert.match(output(page).textContent, /Add to Home Screen/);
        page.document.querySelector('.term-install').click();
        await delay(20);
        assert.match(output(page).textContent, /Add to Home Screen/);
        output(page).replaceChildren();
        usePhone(page);
        await runCommand(page, 'install');
        assert.match(output(page).textContent, /Automatic install is desktop only\. On mobile, Share, then Add to Home Screen\./); assert.ok(output(page).querySelector('.commandMessage'));
        assert.equal(prompted, 1);
    });
});

test('a hardware key on the phone still types into the command', async () => {
    await withPage({}, async (page) => {
        usePhone(page);
        page.window.installMobileInput();
        const input = page.document.getElementById('input');
        input.focus();
        input.dispatchEvent(new page.window.KeyboardEvent('keydown', {
            key: 'm',
            bubbles: true,
            cancelable: true
        }));
        assert.equal(input.value, 'm');
    });
});

test('a key pressed away from the terminal is typed at the cursor', async () => {
    await withPage({}, async (page) => {
        const input = page.document.getElementById('input');
        const line = page.document.querySelector('.input-line');
        let scrolled = 0;
        line.scrollIntoView = function () { scrolled += 1; };
        page.document.body.dispatchEvent(new page.window.KeyboardEvent('keydown', {
            key: 'q',
            bubbles: true,
            cancelable: true
        }));
        assert.equal(input.textContent, 'q');
        assert.equal(page.document.activeElement, input);
        assert.equal(scrolled > 0, true);
        const frame = page.document.createElement('iframe');
        output(page).appendChild(frame);
        frame.focus();
        page.window.dispatchEvent(new page.window.Event('blur'));
        await delay(20);
        assert.equal(page.document.activeElement, input);
    });
});

test('the Spotify loading message already leaves room for the radio and next buttons', async () => {
    await withPage({ catalog: tracks(['a']), played: { tracks: {}, cycle: {}, generation: 1 } }, async (page) => {
        let release;
        const gate = new Promise((resolve) => { release = resolve; });
        const pick = page.window.pickRandomLikedTrackId;
        page.window.pickRandomLikedTrackId = function () {
            return gate.then(function () { return pick(); });
        };
        const pending = runCommand(page, 'music');
        await delay(30);
        const row = output(page).querySelector('.musicPlay');
        const host = row.querySelector('.spotifyHost');
        const rail = row.querySelector('.playRail');
        assert.equal(host.classList.contains('spotifyPending'), true);
        assert.equal(host.querySelector('.spotifyLoading').textContent, 'Loading Spotify…');
        assert.equal(host.nextElementSibling, rail);
        assert.ok(rail.querySelector('.trackRadio'));
        assert.ok(rail.querySelector('.nextMusic'));
        assert.equal(host.dataset.spotifyUri || '', '');
        release();
        await pending;
        assert.equal(host.dataset.spotifyUri, 'spotify:track:a');
        assert.equal(row.querySelectorAll('.playRail').length, 1);
    });
});

test('tapping a help command runs it and keeps it in the history', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'help');
        const whoami = output(page).querySelector('.commandRun[data-command="whoami"]');
        const row = whoami.closest('.helpItem');
        assert.equal(row.querySelector('.helpDesc .commandRun'), null);
        row.querySelector('.helpDesc').click();
        await delay(30);
        assert.equal(output(page).textContent.includes('software engineer'), false);
        whoami.click();
        await delay(30);
        assert.match(output(page).textContent, /software engineer/);
        const input = page.document.getElementById('input');
        input.dispatchEvent(new page.window.KeyboardEvent('keydown', {
            key: 'ArrowUp',
            bubbles: true,
            cancelable: true
        }));
        assert.equal(input.textContent, 'whoami');
        const song = output(page).querySelector('.commandRun[data-command="music song"]');
        song.click();
        assert.equal(input.textContent, 'music ');
        assert.equal(output(page).querySelector('.spotifyHost'), null);
        input.dispatchEvent(new page.window.KeyboardEvent('keydown', {
            key: 'ArrowUp',
            bubbles: true,
            cancelable: true
        }));
        assert.equal(input.textContent, 'music song');
    });
});

test('scrolling across a help command does not run it', async () => {
    await withPage({}, async (page) => {
        await runCommand(page, 'help');
        const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
        assert.match(css, /\.commandRun\s*\{[^}]*touch-action:\s*pan-y/);
        const button = output(page).querySelector('.commandRun[data-command="clear"]');
        const pointer = (type, x) => new page.window.PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            clientX: x,
            clientY: 10
        });
        button.dispatchEvent(pointer('pointerdown', 8));
        page.document.dispatchEvent(pointer('pointermove', 40));
        page.document.dispatchEvent(pointer('pointerup', 40));
        button.click();
        await delay(30);
        assert.ok(output(page).querySelector('.commandRun[data-command="menu"]'));
        usePhone(page);
        const whoami = output(page).querySelector('.commandRun[data-command="whoami"]');
        whoami.dispatchEvent(touchEvent(page, 'touchstart', 10, 10));
        page.document.dispatchEvent(touchEvent(page, 'touchmove', 10, 42));
        whoami.dispatchEvent(touchEvent(page, 'touchend', 10, 42));
        whoami.click();
        await delay(30);
        assert.equal(output(page).textContent.includes('software engineer'), false);
        whoami.dispatchEvent(touchEvent(page, 'touchstart', 12, 12));
        whoami.dispatchEvent(touchEvent(page, 'touchend', 14, 13));
        whoami.click();
        await delay(30);
        assert.equal(output(page).querySelectorAll('p').length, 2);
    });
});

test('the close button closes the tab the same way exit does', async () => {
    await withPage({}, async (page) => {
        const calls = [];
        page.window.close = function () { calls.push('close'); };
        const before = page.window.location.href;
        page.document.querySelector('.term-close').click();
        assert.deepEqual(calls, ['close']);
        assert.equal(page.window.location.href, before);
        assert.equal(before.includes('about:blank'), false);
        await delay(400);
        assert.match(output(page).textContent, /browser didn't allow closing this tab\. Please close it manually\./);
    });
});

test('the phone opens on the command wheel and typing brings the keys back', async () => {
    await withPage({}, async (page) => {
        usePhone(page);
        page.window.installMobileInput();
        const panel = page.document.getElementById('mobile-keyboard');
        assert.equal(panel.dataset.mode, 'commands');
        assert.equal(panel.querySelector('.mobile-command-center').dataset.command, 'music');
        const around = [...panel.querySelectorAll('.mobile-command')].map((button) => button.dataset.command);
        assert.equal(around.length, 22);
        assert.ok(around.includes('login'));
        assert.ok(around.includes('music song'));
        const visible = () => [...panel.querySelectorAll('.mobile-command:not([hidden])')].map((button) => button.dataset.wheelAction || button.dataset.command);
        assert.deepEqual(visible(), ['menu-cycle', 'next', 'volume', 'previous']);
        assert.equal(panel.querySelector('[data-wheel-action="menu-cycle"]').textContent, 'MENU');
        assert.equal(panel.querySelector('[data-wheel-next]'), null);
        assert.equal(panel.querySelector('[data-wheel-action="volume"]').textContent, 'VOL');
        assert.ok(panel.querySelector('[data-wheel-action="previous"] svg.mp4-icon rect'));
        assert.ok(panel.querySelector('[data-wheel-action="next"] svg.mp4-icon rect'));
        assert.equal(panel.querySelectorAll('.mobile-command-center svg.mp4-play-icon rect').length, 2);
        const playIcon = panel.querySelector('.mobile-command-center svg.mp4-play-icon');
        assert.equal(playIcon.getAttribute('viewBox'), '0 0 34 20');
        assert.deepEqual([...playIcon.querySelectorAll('rect')].map((rect) => rect.getAttribute('x')), ['20', '29']);
        panel.querySelector('[data-wheel-action="menu-cycle"]').click();
        assert.deepEqual(visible(), ['menu-cycle', 'liked', 'list', 'music song']);
        assert.equal(panel.querySelector('.mobile-command[data-command="list"][data-wheel-page="1"]').classList.contains('pos-right'), true);
        panel.querySelector('[data-wheel-action="menu-cycle"]').click();
        assert.deepEqual(visible(), ['menu-cycle', 'login', 'clear', 'tgif']);
        assert.equal(panel.querySelector('.mobile-command[data-command="login"][data-wheel-page="2"]').classList.contains('pos-left'), true);
        assert.equal(panel.querySelector('.mobile-command[data-command="clear"][data-wheel-page="2"]').classList.contains('pos-right'), true);
        assert.equal(panel.querySelector('.mobile-command[data-command="tgif"][data-wheel-page="2"]').classList.contains('pos-bottom'), true);
        for (let i = 0; i < 5; i++) panel.querySelector('[data-wheel-action="menu-cycle"]').click();
        assert.deepEqual(visible(), ['menu-cycle', 'next', 'volume', 'previous']);
        const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
        assert.match(css, /\.mobile-command-wheel \{[^}]*border-radius: 50%/);
        assert.match(css, /\.mobile-command-wheel \{[^}]*background: radial-gradient\(circle at 50% 38%, #ffffff/);
        assert.match(css, /\.mobile-command-wheel::before \{[^}]*box-shadow: inset/);
        // The icon selectors must outrank the generic keyboard rule
        // (.mobile-keyboard button svg, 20px); a bare .mp4-icon class
        // loses that specificity fight and the icons stay tiny.
        assert.match(css, /\.mobile-keyboard button svg \{[^}]*width: 20px/);
        assert.match(css, /\.mobile-keyboard button svg\.mp4-icon \{[^}]*flex: 0 0 auto;[^}]*width: calc\(var\(--wheel\) \* \.093\)/s);
        assert.match(css, /\.mobile-keyboard button svg\.mp4-play-icon \{[^}]*flex: 0 0 auto;[^}]*width: calc\(var\(--wheel\) \* \.102\)/s);
        assert.match(css, /\.mp4-control \{[^}]*font-weight: 600/);
        assert.match(css, /\.output img\.rickGif \{[^}]*width: min\(52vw, 190px\)/);
        assert.match(css, /\.output a \{[^}]*color: #bfe9ff/);
        assert.match(css, /data-command="changelog"[^}]*font-size: calc\(var\(--wheel\) \* \.040\)/s);
        assert.match(css, /\.output img\.kaliPhoto \{[^}]*width: 110px/);
        assert.match(css, /:root \{[^}]*color-scheme: dark/);
        assert.match(css, /html \{[^}]*background: #262b32/);
        assert.doesNotMatch(css, /body \{[^}]*border-radius: 44px;/s);
        assert.match(css, /\.mobile-keyboard \{[^}]*border-radius: 44px 44px 0 0;/s);
        assert.doesNotMatch(css, /mobile-wheel-more/);
        assert.match(css, /--wheel: min\(84vw, 46dvh, 360px\)/);
        assert.match(css, /\.mobile-command-wheel \{[^}]*flex: 0 0 auto;[^}]*margin: auto;/s);
        assert.match(css, /\.terminal \{[^}]*margin: 16px;/s);
        assert.match(css, /0 0 0 6px #7d858f, 0 8px 0 #171b20/);
        assert.match(css, /\.mobile-keyboard \{[^}]*height: calc\(var\(--wheel\) \+ 16vw \+ env\(safe-area-inset-bottom\)\)/);
        assert.match(css, /\.mobile-keyboard-keys \{[^}]*justify-content: flex-end/);
        assert.match(css, /\.mobile-keyboard-keys button \{[^}]*height: 52px/);
        assert.match(css, /\.shareButton \{[^}]*border-left: 3px solid #8fe3ff/);
        const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
        assert.match(html, /name="color-scheme" content="dark"/);
        assert.match(html, /name="theme-color" content="#262b32"/);

        panel.querySelector('.mobile-command[data-command="login"]').click();
        await delay(30);
        assert.equal(panel.dataset.mode, 'keys');
        page.document.querySelector('#mobile-keyboard button[data-key="a"]').click();
        assert.equal(page.document.getElementById('input').value, '•');
        page.document.querySelector('#mobile-keyboard button[data-key="enter"]').click();
        await delay(30);
        assert.equal(panel.dataset.mode, 'commands');

        panel.querySelector('.mobile-command[data-command="music song"]').click();
        await delay(30);
        assert.equal(panel.dataset.mode, 'keys');
        assert.equal(page.document.getElementById('input').value, 'music ');
        assert.match(output(page).textContent, /Type the song name, then press Enter/);
        page.document.querySelector('#mobile-keyboard button[data-key="back"]').click();
        assert.equal(page.document.getElementById('input').value, 'music ');
        page.document.querySelector('#mobile-keyboard button[data-key="enter"]').click();
        await delay(30);
        assert.equal(panel.dataset.mode, 'keys');
        assert.match(output(page).textContent, /Type the song name first/);
        for (const key of ['s', 'o', 'n', 'g', ' ', 'a']) {
            page.document.querySelector('#mobile-keyboard button[data-key="' + key + '"]').click();
        }
        assert.equal(page.document.getElementById('input').value, 'music song a');
        page.document.querySelector('#mobile-keyboard button[data-key="enter"]').click();
        await delay(60);
        assert.equal(panel.dataset.mode, 'commands');
        assert.equal(output(page).querySelector('.spotifyHost').dataset.spotifyUri, 'spotify:track:a');
        panel.querySelector('.mobile-command[data-command="music song"]').click();
        await delay(30);
        page.document.querySelector('#mobile-keyboard button[data-key="commands"]').click();
        assert.equal(panel.dataset.mode, 'commands');
        assert.equal(page.document.getElementById('input').value, '');
        assert.match(output(page).textContent, /Music search cancelled/);

        // One real tap fires pointerdown, touchstart and click. After the
        // panel swaps to keys, the later events must not press a key.
        await delay(50);
        const songButton = panel.querySelector('.mobile-command[data-command="music song"]');
        const tap = (type) => {
            const event = new page.window.PointerEvent(type, { bubbles: true, cancelable: true });
            Object.defineProperty(event, 'clientX', { value: 220 });
            Object.defineProperty(event, 'clientY', { value: 500 });
            Object.defineProperty(event, 'button', { value: 0 });
            return event;
        };
        songButton.dispatchEvent(tap('pointerdown'));
        assert.equal(panel.dataset.mode, 'keys');
        const backButton = page.document.querySelector('#mobile-keyboard button[data-key="commands"]');
        backButton.dispatchEvent(touchEvent(page, 'touchstart', 222, 502));
        backButton.dispatchEvent(tap('click'));
        assert.equal(panel.dataset.mode, 'keys');
        assert.equal(page.document.getElementById('input').value, 'music ');
        assert.equal((output(page).textContent.match(/Music search cancelled/g) || []).length, 1);
    });
});


test('the MP4 wheel menu, volume bar and song history work', async () => {
    await withPage({ catalog: tracks(['a', 'b', 'c']) }, async (page) => {
        usePhone(page);
        page.window.installMobileInput();
        const panel = page.document.getElementById('mobile-keyboard');
        const wheel = panel.querySelector('.mobile-command-wheel');

        for (let i = 0; i < 6; i++) panel.querySelector('[data-wheel-action="menu-cycle"]').click();
        panel.querySelector('[data-command="help"]').click();
        await delay(30);
        panel.querySelector('[data-wheel-action="menu-cycle"]').click();
        assert.match(output(page).textContent, /help/);
        assert.equal(commandNames(page).includes('music song'), true);
        assert.equal(commandNames(page).includes('previous music'), true);
        assert.equal(commandNames(page).includes('next music'), true);

        await runCommand(page, 'music Song a');
        await runCommand(page, 'music Song b');
        panel.querySelector('[data-wheel-action="previous"]').click();
        await delay(30);
        let hosts = output(page).querySelectorAll('.spotifyHost');
        assert.equal(hosts[hosts.length - 1].dataset.spotifyUri, 'spotify:track:a');
        panel.querySelector('[data-wheel-action="next"]').click();
        await delay(30);
        hosts = output(page).querySelectorAll('.spotifyHost');
        assert.equal(hosts[hosts.length - 1].dataset.spotifyUri, 'spotify:track:b');

        panel.querySelector('[data-wheel-action="volume"]').click();
        assert.equal(wheel.dataset.volumeMode, 'on');
        const volumeJokes = [...output(page).querySelectorAll('.commandMessage')]
            .filter((message) => message.textContent.includes('volume button is just 4fun'));
        assert.equal(volumeJokes.length, 1);
        assert.equal(volumeJokes[0].textContent, 'The volume button is just 4fun. Your phone still owns the real volume ;)');
        panel.querySelector('[data-wheel-action="previous"]').click();
        assert.equal(wheel.dataset.volume, '90');
        assert.equal(wheel.querySelector('.mobile-volume-value').textContent, '90%');
        assert.equal(wheel.querySelector('.mobile-volume-fill').style.width, '90%');
        assert.equal(page.window.localStorage.getItem('siteVolume'), '0.9');
        panel.querySelector('[data-wheel-action="next"]').click();
        assert.equal(wheel.dataset.volume, '100');
        panel.querySelector('[data-wheel-action="volume"]').click();
        assert.equal(wheel.dataset.volumeMode, 'off');
        assert.equal([...output(page).querySelectorAll('.commandMessage')]
            .filter((message) => message.textContent.includes('volume button is just 4fun')).length, 1);
    });
});

test('dragging around the outer ring spins the wheel pages', async () => {
    await withPage({}, async (page) => {
        usePhone(page);
        page.window.installMobileInput();
        const panel = page.document.getElementById('mobile-keyboard');
        const wheel = panel.querySelector('.mobile-command-wheel');
        // Wheel sits at 50..350 on both axes, center 200,200.
        wheel.getBoundingClientRect = () => ({
            left: 50, top: 50, right: 350, bottom: 350, width: 300, height: 300, x: 50, y: 50
        });
        const visible = () => [...panel.querySelectorAll('.mobile-command:not([hidden])')]
            .map((button) => button.dataset.wheelAction || button.dataset.command);
        const pointer = (type, angleDeg, radius) => {
            const angle = angleDeg * Math.PI / 180;
            const r = radius == null ? 120 : radius;
            const event = new page.window.PointerEvent(type, { bubbles: true, cancelable: true });
            Object.defineProperty(event, 'clientX', { value: 200 + r * Math.cos(angle) });
            Object.defineProperty(event, 'clientY', { value: 200 + r * Math.sin(angle) });
            Object.defineProperty(event, 'button', { value: 0 });
            Object.defineProperty(event, 'pointerId', { value: 7 });
            return event;
        };
        const spin = (fromDeg, toDeg, target) => {
            const el = target || wheel;
            el.dispatchEvent(pointer('pointerdown', fromDeg));
            const steps = Math.max(2, Math.round(Math.abs(toDeg - fromDeg) / 10));
            for (let i = 1; i <= steps; i++) {
                el.dispatchEvent(pointer('pointermove', fromDeg + (toDeg - fromDeg) * i / steps));
            }
            el.dispatchEvent(pointer('pointerup', toDeg));
        };

        assert.deepEqual(visible(), ['menu-cycle', 'next', 'volume', 'previous']);
        // Clockwise from the top quadrant into the right quadrant: one
        // page forward, and the MENU command under the starting finger
        // never fires.
        spin(-90, 0, panel.querySelector('[data-wheel-action="menu-cycle"]'));
        assert.equal(wheel.dataset.wheelPage, '1');
        assert.deepEqual(visible(), ['menu-cycle', 'liked', 'list', 'music song']);
        assert.equal(panel.querySelector('.mobile-command[data-command="list"][data-wheel-page="1"]').classList.contains('pos-right'), true);
        assert.equal(wheel.classList.contains('is-spinning'), false);
        assert.equal(wheel.dataset.activeQuadrant, undefined);
        // The ghost click after the drag must not run a command.
        panel.querySelector('.mobile-command[data-command="list"]').click();
        assert.equal(output(page).querySelector('.rickGif'), null);
        await delay(750);

        // Counterclockwise back into the top quadrant goes one page back.
        spin(0, -90);
        assert.equal(wheel.dataset.wheelPage, '0');
        assert.deepEqual(visible(), ['menu-cycle', 'next', 'volume', 'previous']);
        await delay(750);

        // A full clockwise turn crosses four quadrants, so four pages.
        spin(-90, 270);
        assert.equal(wheel.dataset.wheelPage, '4');
        await delay(750);

        // A short drag inside the top quadrant changes nothing and does
        // not fire the command it started on.
        spin(-90, -65, panel.querySelector('[data-wheel-action="menu-cycle"]'));
        assert.equal(wheel.dataset.wheelPage, '4');
        await delay(750);

        // A plain tap on the ring still runs its command on release.
        const menu = panel.querySelector('[data-wheel-action="menu-cycle"]');
        menu.dispatchEvent(pointer('pointerdown', -90));
        assert.equal(wheel.dataset.wheelPage, '4');
        assert.equal(wheel.dataset.activeQuadrant, 'top');
        menu.dispatchEvent(pointer('pointerup', -90));
        assert.equal(wheel.dataset.wheelPage, '5');
        assert.equal(wheel.dataset.activeQuadrant, undefined);
        await delay(750);

        // Starting on the center never spins, however far the finger goes.
        const center = panel.querySelector('.mobile-command-center');
        center.dispatchEvent(pointer('pointerdown', -90, 10));
        center.dispatchEvent(pointer('pointermove', 0, 120));
        center.dispatchEvent(pointer('pointermove', 90, 120));
        center.dispatchEvent(pointer('pointerup', 90, 120));
        assert.equal(wheel.dataset.wheelPage, '5');
        await delay(80);

        // Travel inside one quadrant never swaps the page, however far
        // the finger goes, and that quadrant stays lightly highlighted.
        wheel.dispatchEvent(pointer('pointerdown', -30));
        assert.equal(wheel.dataset.activeQuadrant, 'right');
        wheel.dispatchEvent(pointer('pointermove', 0));
        wheel.dispatchEvent(pointer('pointermove', 30));
        assert.equal(wheel.dataset.wheelPage, '5');
        assert.equal(wheel.dataset.activeQuadrant, 'right');
        wheel.dispatchEvent(pointer('pointerup', 30));
        assert.equal(wheel.dataset.activeQuadrant, undefined);
        await delay(750);

        // Crossing a diagonal seam into the next quadrant is the swap,
        // even when the finger only travelled a few degrees to get there.
        spin(-50, -40);
        assert.equal(wheel.dataset.wheelPage, '6');

        const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
        assert.match(css, /\.mobile-command-wheel \{[^}]*touch-action: none/);
        assert.match(css, /data-active-quadrant="right"[^}]*--active-quadrant-start: 45deg/);
        assert.match(css, /conic-gradient\(from var\(--active-quadrant-start\), rgba\(20,121,201,\.11\) 0deg 90deg/);
    });
});
