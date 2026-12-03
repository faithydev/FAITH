import { Injectable } from '@nestjs/common';

/** What a topic subscription is about, so access can be taken back when membership ends. */
export type TopicMeta = { communityId?: string; host?: boolean };

export type PersonRef = { id: string; name: string };

/** One open connection. A person with three tabs is three peers with the same user id. */
export interface Peer {
  readonly id: string;
  userId: string | null;
  sessionId: string | null;
  name: string;
  readonly topics: Map<string, TopicMeta>;
  voice: { communityId: string; channelId: string } | null;
  send(raw: string): void;
}

const frame = (topic: string, type: string, data: unknown) => JSON.stringify({ t: 'event', topic, type, data });

/**
 * Who listens to what, in this process. Writes go through the REST API, which saves them and then
 * calls `publish`; the hub only fans events out. One API instance needs nothing more. Several
 * instances would put a Redis channel behind `publish` (REDIS_URL), which this class keeps easy:
 * every outgoing event passes through `publish`.
 */
@Injectable()
export class RealtimeHub {
  private readonly topics = new Map<string, Set<Peer>>();
  readonly peers = new Set<Peer>();

  add(peer: Peer) {
    this.peers.add(peer);
  }

  /** Subscribes and, for a community, tells the others this person came online. */
  join(peer: Peer, topic: string, meta: TopicMeta) {
    let set = this.topics.get(topic);
    if (!set) this.topics.set(topic, (set = new Set()));
    const firstOfUser = !!peer.userId && ![...set].some((p) => p.userId === peer.userId);
    set.add(peer);
    peer.topics.set(topic, meta);
    if (topic.startsWith('community:')) {
      if (firstOfUser) this.publish(topic, 'presence.join', { id: peer.userId!, name: peer.name } satisfies PersonRef, peer);
      peer.send(frame(topic, 'presence.snapshot', { online: this.people(topic), voice: this.voiceIn(meta.communityId!) }));
    }
  }

  leave(peer: Peer, topic: string) {
    const set = this.topics.get(topic);
    peer.topics.delete(topic);
    if (!set?.delete(peer)) return;
    if (set.size === 0) this.topics.delete(topic);
    if (topic.startsWith('community:') && peer.userId && ![...(set ?? [])].some((p) => p.userId === peer.userId)) {
      this.publish(topic, 'presence.leave', { id: peer.userId });
    }
    const cid = topic.slice('community:'.length);
    if (topic.startsWith('community:') && peer.voice?.communityId === cid) this.setVoice(peer, null);
  }

  /** The connection closed. */
  drop(peer: Peer) {
    if (peer.voice) this.setVoice(peer, null);
    for (const topic of [...peer.topics.keys()]) this.leave(peer, topic);
    this.peers.delete(peer);
  }

  publish(topic: string, type: string, data: unknown, except?: Peer) {
    const set = this.topics.get(topic);
    if (!set?.size) return;
    const raw = frame(topic, type, data);
    for (const p of set) if (p !== except) p.send(raw);
  }

  toUser(userId: string, type: string, data: unknown) {
    this.publish(`user:${userId}`, type, data);
  }

  has(topic: string) {
    return (this.topics.get(topic)?.size ?? 0) > 0;
  }

  /** Open connections on a topic: for a broadcast, the number watching right now (its host's studio aside). */
  count(topic: string) {
    let n = 0;
    for (const p of this.topics.get(topic) ?? []) if (!p.topics.get(topic)?.host) n += 1;
    return n;
  }

  /** Distinct signed-in people on a topic. */
  people(topic: string): PersonRef[] {
    const seen = new Map<string, PersonRef>();
    for (const p of this.topics.get(topic) ?? []) if (p.userId && !seen.has(p.userId)) seen.set(p.userId, { id: p.userId, name: p.name });
    return [...seen.values()];
  }

  /** Who sits in each voice room of a community. */
  voiceIn(communityId: string): Record<string, PersonRef[]> {
    const rooms: Record<string, Map<string, PersonRef>> = {};
    for (const p of this.peers) {
      if (p.voice?.communityId !== communityId || !p.userId) continue;
      (rooms[p.voice.channelId] ??= new Map()).set(p.userId, { id: p.userId, name: p.name });
    }
    return Object.fromEntries(Object.entries(rooms).map(([k, v]) => [k, [...v.values()]]));
  }

  /** Enters or leaves a voice room and tells the community who is in which room now. */
  setVoice(peer: Peer, next: { communityId: string; channelId: string } | null) {
    const before = peer.voice;
    if (before?.channelId === next?.channelId) return;
    peer.voice = next;
    const changed = new Set([before?.communityId, next?.communityId].filter(Boolean) as string[]);
    for (const cid of changed) this.publish(`community:${cid}`, 'voice.state', this.voiceIn(cid));
  }

  /** Membership ended (a ban, or an expired subscription): closes what it opened. */
  revokeCommunity(userId: string, communityId: string) {
    for (const peer of this.peers) {
      if (peer.userId !== userId) continue;
      for (const [topic, meta] of [...peer.topics]) {
        if (meta.communityId !== communityId) continue;
        this.leave(peer, topic);
        peer.send(JSON.stringify({ t: 'revoked', topic }));
      }
      if (peer.voice?.communityId === communityId) this.setVoice(peer, null);
    }
  }

  /** A session ended: its connections close. */
  closeSession(sessionId: string, close: (peer: Peer) => void) {
    for (const peer of [...this.peers]) if (peer.sessionId === sessionId) close(peer);
  }
}
