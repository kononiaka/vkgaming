function truncateChatMessage(message, maxLen = 500) {
    const text = String(message || '').trim();
    if (text.length <= maxLen) {
        return text;
    }
    return `${text.slice(0, maxLen - 1)}…`;
}

module.exports = {
    truncateChatMessage
};