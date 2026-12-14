const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'voiceKicks.json');

let bans = {};          // { "channelId:userId": untilTs }
const votes = new Map(); // channelId -> Map(targetId -> Set(voterId))
const joinedOrder = new Map(); // channelId -> Map(userId -> firstJoinedAt)

try {
    if (fs.existsSync(FILE)) {
        bans = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
    }
} catch (e) {
    console.error('Не удалось загрузить voiceKicks.json:', e);
    bans = {};
}

function save() {
    try {
        fs.writeFileSync(FILE, JSON.stringify(bans, null, 2), 'utf8');
    } catch (e) {
        console.error('Не удалось сохранить voiceKicks.json:', e);
    }
}

function key(channelId, userId) {
    return `${channelId}:${userId}`;
}

function banUser(channelId, userId, ms = 60 * 60 * 1000) {
    bans[key(channelId, userId)] = Date.now() + ms;
    save();
}

function isBanned(channelId, userId) {
    const until = bans[key(channelId, userId)];
    if (!until) return false;
    if (Date.now() >= until) {
        delete bans[key(channelId, userId)];
        save();
        return false;
    }
    return true;
}

function getBanUntil(channelId, userId) {
    const until = bans[key(channelId, userId)];
    return until && until > Date.now() ? until : null;
}

// 🧹 Периодическая чистка истёкших банов
setInterval(() => {
    let changed = false;
    const now = Date.now();
    for (const [k, until] of Object.entries(bans)) {
        if (until <= now) {
            delete bans[k];
            changed = true;
        }
    }
    if (changed) save();
}, 10 * 60 * 1000);

function getVotesFor(channelId) {
    if (!votes.has(channelId)) votes.set(channelId, new Map());
    return votes.get(channelId);
}

function addVote(channelId, targetId, voterId) {
    const chVotes = getVotesFor(channelId);
    if (!chVotes.has(targetId)) chVotes.set(targetId, new Set());
    const set = chVotes.get(targetId);
    if (set.has(voterId)) return { added: false, count: set.size };
    set.add(voterId);
    return { added: true, count: set.size };
}

function removeVote(channelId, targetId, voterId) {
    const chVotes = votes.get(channelId);
    if (!chVotes) return 0;
    const set = chVotes.get(targetId);
    if (!set) return 0;
    set.delete(voterId);
    if (set.size === 0) chVotes.delete(targetId);
    return set.size;
}

function clearVotes(channelId) {
    votes.delete(channelId);
}

function getVoteCount(channelId, targetId) {
    return votes.get(channelId)?.get(targetId)?.size || 0;
}

// =========================
// 🕰️ ПОРЯДОК ЗАХОДА (правило первенства)
// =========================
function markJoined(channelId, userId, joinedAt = null) {
    if (!joinedOrder.has(channelId)) joinedOrder.set(channelId, new Map());
    const ch = joinedOrder.get(channelId);
    if (!ch.has(userId)) {
        ch.set(userId, joinedAt || Date.now());
    }
}

function markLeft(channelId, userId) {
    const ch = joinedOrder.get(channelId);
    if (ch) {
        ch.delete(userId);
        if (ch.size === 0) joinedOrder.delete(channelId);
    }
}

function getJoinedAt(channelId, userId) {
    const ch = joinedOrder.get(channelId);
    return ch?.get(userId) || 0;
}

module.exports = {
    banUser, isBanned, getBanUntil,
    addVote, removeVote, clearVotes, getVoteCount, getVotesFor,
    markJoined, markLeft, getJoinedAt
};