"use strict";

// Each remaining candidate is the root of a tree of direct victories.
// Removing the best exposes only its children as candidates for the next place.
class Tournament {
  constructor(order) {
    this.order = order;
    this.actions = [];
    this.ranking = [];
    this.beaten = Object.fromEntries(order.map(id => [id, []]));
    this.wins = Object.fromEntries(order.map(id => [id, 0]));
    this.startRound(order);
  }

  startRound(pool) {
    while (pool.length === 1) {
      this.ranking.push(pool[0]);
      pool = this.beaten[pool[0]];
    }
    this.pair = pool.slice(0, 2);
    this.queue = pool.slice(2);
    this.champion = null;
    this.total = Math.max(0, pool.length - 1);
  }

  get round() { return this.total - this.queue.length; }
  get complete() { return !this.pair.length; }
  get place() { return this.ranking.length + 1; }

  act(action) {
    if (this.complete) return;
    if (action === 'skip') {
      if (!this.queue.length) return;
      const side = this.champion === 1 ? 0 : 1;
      this.queue.push(this.pair[side]);
      this.pair[side] = this.queue.shift();
    } else {
      if (action !== 0 && action !== 1) return;
      const winner = this.pair[action];
      this.beaten[winner].push(this.pair[1 - action]);
      this.wins[winner]++;
      this.champion = action;
      if (this.queue.length) {
        this.pair[1 - action] = this.queue.shift();
      } else {
        this.startRound([winner]);
      }
    }
    this.actions.push(action);
  }

  static replay(order, actions) {
    const game = new Tournament(order);
    for (const action of actions) game.act(action);
    return game;
  }
}
if (typeof module !== 'undefined') module.exports = Tournament;
