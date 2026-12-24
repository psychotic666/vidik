"use strict";

// Initial shuffle fixes the bracket. Replaying a vote or skip never redraws a pair.
class Classic {
  constructor(order) {
    this.order = order;
    this.actions = [];
    this.ranking = [];
    this.wins = Object.fromEntries(order.map(id => [id, 0]));
    this.champion = null;
    this.begin(order);
  }
  begin(pool) {
    this.size = pool.length;
    this.phase = this.size === 4 ? 'semi' : 'regular';
    this.total = Math.floor(pool.length / 2);
    this.next = [];
    // With an odd number, the last entrant advances and plays first next time.
    this.advanced = this.size % 2 ? pool.at(-1) : null;
    if (this.advanced) this.next.push(this.advanced);
    this.losers = [];
    this.queue = pool.slice(0, this.total * 2);
    this.draw();
  }
  draw() { this.pair = this.queue.splice(0, 2); }
  get complete() { return this.ranking.length > 0; }
  get round() { return this.total - this.queue.length / 2; }
  get stage() {
    if (this.phase === 'bronze') return 'За 3-е место';
    if (this.phase === 'final') return 'Финал';
    if (this.size === 4) return 'Полуфинал';
    if (this.size === 8) return 'Четвертьфинал';
    return this.size + ' в игре';
  }
  act(action) {
    if (this.complete) return;
    if (action === 'skip') {
      if (!this.queue.length) return;
      this.queue.push(...this.pair);
      this.draw();
    } else {
      if (![0,1].includes(action)) return;
      const winner = this.pair[action], loser = this.pair[1-action];
      this.wins[winner]++;
      if (this.phase === 'final') {
        this.ranking = [winner, loser, ...this.bronze];
        this.pair = [];
      } else if (this.phase === 'bronze') {
        this.bronze = [winner, loser];
        this.phase = 'final';
        this.pair = this.next.slice();
      } else {
        this.next.push(winner);
        this.losers.push(loser);
        if (this.queue.length) this.draw();
        else if (this.phase === 'semi') {
          this.phase = 'bronze';
          this.total = 1;
          this.pair = this.losers.slice();
        } else this.begin(this.next);
      }
    }
    this.actions.push(action);
  }
  static replay(order, actions) {
    const game = new Classic(order);
    for (const action of actions) game.act(action);
    return game;
  }
}
if (typeof module !== 'undefined') module.exports = Classic;
