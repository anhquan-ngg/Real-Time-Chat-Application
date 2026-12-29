export const channelMembership = (channelId, userId) => ({
    _id: channelId,
    $or: [{ admin: userId }, { members: userId }],
});

export function channelUserIds(channel) {
    return [...new Set([channel.admin, ...channel.members].filter(Boolean).map((member) => String(member._id ?? member)))];
}
