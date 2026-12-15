# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Mutable Client Save State | `js/systems/profile.js` | 794 | `G.Profile.save` returned the live internal save object, allowing any browser console script to set arbitrary coins, tickets, Pokémon, star levels, and shinies and persist them with `commit()`/`flush()`. | High | Fixed | Kept `save` private inside the closure, returned a deep-frozen clone from `get save()` and `snapshot()`, and froze the exported `G.Profile` API. |
| Exposed Grant & Debug Cheats | `js/core/db.js`, `js/systems/gacha.js`, `js/systems/progress-fix.js` | 39 | Public helpers (`G.DB.grant`, `G.DB.grantShiny`, `G.Profile.grantBundle`, `G.Progress.grant`, `G.Gacha.debugForceShiny`) allowed instant unlocking of Pokémon, shinies, currencies, and shiny RNG manipulation from the console. | High | Fixed | Removed `grantBundle`, `Progress.grant`, and `debugForceShiny`, disabled `DB.grant`/`DB.grantShiny`, froze exports, and routed legitimate rewards through scoped `G.Profile` mutators. |
| Unbounded Client Run Rewards | `js/systems/profile.js` | 730 | `recordGauntletResult` and `markBossSpecial` accepted arbitrary currency/boss flags even outside an active Boss Rush session. | Medium | Fixed | Required `G.BossRush.active` to be true and clamped per-run coin, ticket, and boss increments to valid gameplay bounds. |
| Unsealed Local Storage Cache | `js/systems/profile.js` | 203 | `localStorage` save JSON could be edited manually or overwritten by an exploit script and reloaded cleanly. | Medium | Fixed | Added integrity hashing (`computeSeal`) for stored caches, discarded tampered local caches, prioritized authoritative cloud currency balances on sync, and stripped legacy `hack`-originated entries. |
| Unchecked Cloud Save Updates | `supabase/schema.sql` | 168 | Direct authenticated REST updates to `public.users.save` had no server-side validation against negative balances or impossible single-request jumps. | High | Needs Follow-Up | Added `protect_user_save_integrity()` trigger before `INSERT`/`UPDATE` on `public.users` to reject negative currencies and anomalous jumps for non-admin users (apply updated `supabase/schema.sql` in Supabase SQL Editor). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Dependency Audit | `bun.lock` | Ran `bun audit`: 0 vulnerabilities found across 65 packages. |
| Save State Access | `js/systems/profile.js`, `js/core/db.js` | External reads receive deep-frozen clones; legitimate gameplay changes go through validated action methods (`pullGacha`, `buyUpgrade`, `claimCalendarGift`, `claimRankingReward`, `recordClassicRun`, `withProgressSave`). |
| Service Worker Cache | `sw.js`, `index.html` | Bumped script query strings (`?v=pb9`) and Service Worker cache key (`pokeboss-code-v10`) so clients receive the hardened scripts immediately. |

## PoC Verification

### Console Save-State Manipulation Exploit Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Side Save State Tampering & Arbitrary Unlocking |
| Impact | High |
| Affected File | `js/systems/profile.js:775-798` |
| Test Scenario | Executed the reported DevTools console payload setting `s.coins = 99999999`, `s.tickets = { t1: 999, t10: 999 }`, unlocking all `G.DEX_BY` Pokémon at ★10 and shinies (`from: 'hack'`), followed by `G.Profile.commit(true); G.Profile.flush(true);`, plus tampered `localStorage` reload and direct calls to `DB.grant(150, 'hack')` and `recordGauntletResult(...)`. |

#### How It Was Fixed
The live `save` object is encapsulated privately in `G.Profile`, `G.Profile.save` and `G.DB.save` return deep-frozen clones, public grant/cheat methods were removed or disabled, `localStorage` entries are integrity-sealed, and `supabase/schema.sql` adds a database trigger validating save deltas.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Console script reads `const s = G.Profile.save;` and attempts to mutate `s.coins`, `s.tickets`, `s.owned`, and `s.shiny` | Receives a `deepFreeze(clone(save))` snapshot (`js/systems/profile.js:794`); mutations fail silently on existing frozen keys (`s.coins`, `s.owned`) and throw `TypeError: Cannot set properties of undefined (setting 'stars')` on new DEX keys, leaving internal `save` untouched |
| 2 | Even when targeting existing frozen properties before calling `G.Profile.commit(true)` / `G.Profile.flush(true)` | Internal `save` retains `coins: 800`, `tickets.t1: 5`, `owned: 4` (starter ★1), `shiny: 0`; `localStorage` seals only legitimate state |
| 3 | Direct `localStorage` modification (`rawStored.d.coins = 99999999`) followed by `G.Profile.init()` | `readLS()` detects hash mismatch in `computeSeal()` (`js/systems/profile.js:210-212`), discards the tampered cache, and initializes clean state (`coins: 800`) |
| 4 | Calling `G.DB.grant(150, 'hack')`, `G.Gacha.debugForceShiny`, `G.Progress.grant`, or `recordGauntletResult` outside an active Boss Rush | `DB.grant` returns `false`, cheat functions are `undefined`, and `recordGauntletResult` exits at `js/systems/profile.js:731` without granting coins or tickets |
| 5 | Legitimate flows (`buyUpgrade`, `pullGacha`, `Progress.event` + `Progress.claim`) | All legitimate progression paths succeed and persist normally |

#### Conclusion
**Fix Verified** - Verified in Node VM simulation that the reported console cheat payload, legacy debug backdoors, inactive Boss Rush reward injection, and `localStorage` tampering all leave game progress unchanged while legitimate gameplay works normally.
