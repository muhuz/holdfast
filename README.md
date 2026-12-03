# Holdfast: a LAN deck-building game

![Holdfast: a game in progress with Tidewater cards, two bots, the turn timer and the live log](docs/screenshot.png)

Holdfast is a deck-building card game for 2 to 6 players. It uses Dominion-style rules with its own cards. One computer runs the server, and everyone else plays in a web browser on the same Wi-Fi or network. Phones work too.

## Setup (one time, on the host computer)

1. Install **Node.js 18 or newer** from https://nodejs.org. You don't need to install anything else; the game has no dependencies.
2. Unzip this folder somewhere.

## Run it

- **Windows:** double-click `start.bat`
- **Mac:** double-click `start.command`. If macOS blocks it, right-click it and choose Open.
- **Any OS:** open a terminal in this folder and run `node server.js`

The window prints the address to use, for example:

```
On this computer:          http://localhost:3000
Friends on your network:   http://192.168.1.23:3000
```

The host opens the first address and clicks **Create a game**. Each game gets its own link, like `http://192.168.1.23:3000/g/KQZP`, shown in the lobby with a **Copy link** button. Send it to your friends; anyone with it can join and pass it on. Several games can run on one server at the same time. A friend who opens the plain address instead can type the 4-letter code under **Join with a code**.

Games live in the server's memory: stopping the server ends them. A game that nobody is connected to is deleted after 30 minutes, and any game is deleted after 6 hours without activity.

To use a different port, run `PORT=4000 node server.js` (Mac/Linux) or `set PORT=4000 && node server.js` (Windows).

**If friends can't connect:** the host's firewall is usually the cause. Allow Node.js through it when Windows asks, or allow incoming connections on port 3000. Also check that everyone is on the same network and not on a guest Wi-Fi that isolates devices.

## Play with friends who aren't on your Wi-Fi

On a Mac, double-click **`share.command`** instead of `start.command`. If macOS blocks it, right-click it and choose Open. It starts the game and creates a free public link through Cloudflare (no account needed; it installs `cloudflared` with Homebrew the first time). Look for the line:

```
>>> SHARE THIS LINK:  https://something-random.trycloudflare.com
```

Open that link and click **Create a game**, then send your friends the game's own link from the lobby (it ends in `/g/` and a 4-letter code). The tunnel address changes each time you start it and stops working when you close the window. Anyone with a game's link can join its lobby, so share it only with people you're playing with.

## Expansions

In the lobby, the host chooses which card sets to use.

- **Heartland:** the core set.
- **Gilded Halls:** wealth and big money. Platinum and Colony (lobby setting: Auto adds them when a random kingdom card is from Gilded Halls, or pick Always or Never), VP tokens, Treasures with abilities, cost reducers, and Curses that count as Treasures when Quack is in the game. You can't play Treasures after you buy something.
- **Far Roads:** journeys and quests. Travellers that upgrade, Duration and Reserve (Tavern mat) cards, all 20 Events, tokens on Supply piles, and the Journey, −1 Card, −$1 and Estate tokens.
- **Tidewater:** life at sea. Duration cards, the Reef Hamlet (Native Village) and Atoll (Island) mats, Far Station's extra turns, and Buccaneer, which can be played on other players' turns.
- **Iron Crown:** empire building. Debt costs (pay them off before you buy again), five split piles and the Forts pile (only the top card can be bought), Gathering cards that pile up VP, all 13 Events and all 21 Landmarks, which hand out VP during the game or change how you score.

Set ids from earlier versions of Holdfast still work in `--sets` flags and saved training results; they map to the new names automatically.

### Card names (Gilded Halls)

| Dominion card | Holdfast name |
|---|---|
| Anvil | Hammerstone |
| Bank | Treasury |
| Bishop | Almoner |
| Charlatan | Quack |
| City | Boomtown |
| Clerk | Bailiff |
| Collection | Tithe Box |
| Colony | Colony |
| Crystal Ball | Scrying Orb |
| Expand | Expansion |
| Forge | Foundry |
| Grand Market | Bazaar Row |
| Hoard | Stockpile |
| Investment | Speculation |
| King's Court | Grand Encore |
| Magnate | Tycoon |
| Mint | Coin Press |
| Monument | Ledger |
| Peddler | Hawker |
| Platinum | Platinum |
| Quarry | Stone Pit |
| Rabble | Mob |
| Tiara | Diadem |
| Vault | Strongroom |
| War Chest | Plunder Chest |
| Watchtower | Beacon Tower |
| Worker's Village | Mill Village |

### Card names (Far Roads)

| Dominion card | Holdfast name |
|---|---|
| Alms | Charity |
| Amulet | Charm Stone |
| Artificer | Tinkerer |
| Ball | Gala |
| Bonfire | Pyre |
| Borrow | IOU |
| Bridge Troll | Toll Ogre |
| Caravan Guard | Escort |
| Champion | Legend |
| Coin of the Realm | Lucky Coin |
| Disciple | Acolyte |
| Distant Lands | Far Shores |
| Dungeon | Oubliette |
| Duplicate | Mimic |
| Expedition | Long Voyage |
| Ferry | Toll Road |
| Fugitive | Outlaw |
| Gear | Satchel |
| Giant | Colossus |
| Guide | Trail Guide |
| Haunted Woods | Eerie Forest |
| Hero | Paladin |
| Hireling | Retainer |
| Inheritance | Bequest |
| Lost Arts | Old Lore |
| Lost City | Hidden Valley |
| Magpie | Jackdaw |
| Messenger | Courier |
| Miser | Skinflint |
| Mission | Second Wind |
| Page | Squire |
| Pathfinding | Trailblazing |
| Peasant | Farmhand |
| Pilgrimage | Grand Tour |
| Plan | Blueprint |
| Port | Harbor Town |
| Quest | Errand |
| Raid | Ransack |
| Ranger | Woodsman |
| Ratcatcher | Rat Catcher |
| Raze | Demolish |
| Relic | Cursed Idol |
| Royal Carriage | Gilded Coach |
| Save | Stash |
| Scouting Party | Scout Ahead |
| Seaway | Sea Lane |
| Soldier | Recruit |
| Storyteller | Bard |
| Swamp Hag | Bog Witch |
| Teacher | Sage |
| Trade | Barter |
| Training | Drill |
| Transmogrify | Transmute |
| Travelling Fair | Market Day |
| Treasure Hunter | Scavenger |
| Treasure Trove | Buried Cache |
| Warrior | Swordsman |
| Wine Merchant | Vintner |

### Card names (Tidewater)

| Dominion card | Holdfast name |
|---|---|
| Astrolabe | Sextant |
| Bazaar | Souk |
| Blockade | Harbor Chain |
| Caravan | Supply Barge |
| Corsair | Privateer |
| Cutpurse | Pickpocket |
| Fishing Village | Fishing Cove |
| Haven | Hold Chest |
| Island | Atoll |
| Lighthouse | Signal Fire |
| Lookout | Watch Post |
| Merchant Ship | Trade Cog |
| Monkey | Parrot |
| Native Village | Reef Hamlet |
| Outpost | Far Station |
| Pirate | Buccaneer |
| Sailor | Deckhand |
| Salvager | Wrecker |
| Sea Chart | Portolan |
| Sea Witch | Storm Witch |
| Smugglers | Bootleggers |
| Tactician | Strategist |
| Tide Pools | Rock Pools |
| Treasure Map | Torn Map |
| Treasury | Pay Chest |
| Warehouse | Dockshed |
| Wharf | Quay |

### Card names (Iron Crown)

Kingdom cards (including both halves of each split pile and every Castle, which Holdfast calls Forts):

| Dominion card | Holdfast name |
|---|---|
| Archive | Record Room |
| Bustling Village | Thriving Town |
| Capital | Bond |
| Catapult | Trebuchet |
| Chariot Race | Horse Race |
| Charm | Trinket |
| City Quarter | Old Quarter |
| Crown | Circlet |
| Crumbling Castle | Ruined Fort |
| Emporium | Trading House |
| Encampment | Bivouac |
| Enchantress | Spellweaver |
| Engineer | Architect |
| Farmers' Market | Grange |
| Fortune | Prize Purse |
| Forum | Agora |
| Gladiator | Pit Fighter |
| Grand Castle | Great Fort |
| Groundskeeper | Gardener |
| Haunted Castle | Ghostly Fort |
| Humble Castle | Modest Fort |
| King's Castle | Royal Fort |
| Legionary | Centurion |
| Opulent Castle | Lavish Fort |
| Overlord | Sovereign |
| Patrician | Magistrate |
| Plunder | Booty |
| Rocks | Rubble |
| Royal Blacksmith | Crown Smith |
| Sacrifice | Offering |
| Settlers | Homesteaders |
| Small Castle | Little Fort |
| Sprawling Castle | Vast Fort |
| Temple | Sanctum |
| Villa | Country House |
| Wild Hunt | Great Hunt |

Events:

| Dominion card | Holdfast name |
|---|---|
| Advance | Promote |
| Annex | Reclaim |
| Banquet | Revel |
| Conquest | War March |
| Delve | Dig |
| Dominate | Subjugate |
| Donate | Endow |
| Ritual | Rite |
| Salt the Earth | Scorched Fields |
| Tax | Levy |
| Triumph | Victory Parade |
| Wedding | Betrothal |
| Windfall | Bonanza |

Landmarks:

| Dominion card | Holdfast name |
|---|---|
| Aqueduct | Waterworks |
| Arena | Amphitheater |
| Bandit Fort | Brigand Camp |
| Basilica | Chantry |
| Baths | Hot Springs |
| Battlefield | Old Battleground |
| Colonnade | Arcade |
| Defiled Shrine | Desecrated Altar |
| Fountain | Penny Well |
| Keep | Treasure Hall |
| Labyrinth | Maze |
| Mountain Pass | High Pass |
| Museum | Gallery |
| Obelisk | Monolith |
| Orchard | Grove |
| Palace | Throne Hall |
| Tomb | Barrow |
| Tower | Spire |
| Triumphal Arch | Victory Gate |
| Wall | Rampart |
| Wolf Den | Lair |


## Reading time and Ready

After the host presses Start, everyone gets up to **5 minutes** (the host can change this in the lobby; 0 turns it off) to study the kingdom and their opening hand. A countdown and a **✋ Ready** button appear in the top bar; click again (**↩ Not ready**) to take it back. Play starts as soon as every human is ready, or when the time runs out. Bots are always ready, and nobody's turn clock runs during reading time. If a bot is training during the game, it gets this time too.

Every log line shows the time it happened, in each viewer's own clock.

## Pause

During reading time or the game, the host can press **⏸ Pause** in the top bar. Everything freezes: nobody can play, buy, answer a choice or click Ready, bots stop, and the turn clocks and the reading-time countdown stop. Everyone sees a "Paused" screen, and the log records who paused and resumed. **▶ Resume** (in the top bar or on the pause screen) carries on exactly where things stopped, with the same turn and the same time left. The host can still remove players or abort the game while it's paused.

## Turn timer (poker-style time bank)

It's on by default, and the host can change it in the lobby: **Turn timer — 60 seconds per turn, then a 15-minute time bank**.

- Each turn you get the per-turn time (60 s). If you take longer, the extra comes out of your **time bank**, which lasts the whole game and never refills. Your bank never goes down on other players' turns.
- If someone has to make a choice on another player's turn (an Attack, a Reaction), they get a fresh 60 s for it, then their bank.
- **Out of time** (allowance and bank both used up): your turn ends right there (no more plays or buys), or a pending choice gets the default answer. From then on you get only the per-turn time each turn.
- Clocks show next to each name and in the top bar: ⏱ green while on the per-turn time, ⏳ orange once a bank is in use, and flashing red with under 10 s left. The log notes when someone starts using their bank or runs out.
- Bots are never timed. Settings: 10–600 seconds per turn, 0–120 minutes of bank; untick to turn it off.

## Saving the game log

Press **⬇ Save** on the Log panel, on the full-screen log on phones, or on the game-over screen. It downloads the whole game as a text file such as `holdfast-log-20261126-2154.txt`. The file has the kingdom, the turn order, every log line with its time, and the final scores, including each bot's strategy. It works mid-game too. Any player can save it, and the file holds only what everyone could already see in the log.

## If the page stays blank (tunnels and proxies)

Live updates normally use a streaming connection (Server-Sent Events). Some tunnels and proxies hold streamed responses back, so a player who joins through them would see only the background. When no update arrives within 4 seconds, the page switches to **long-polling** on its own, which works through any proxy. You'll see "No live updates over SSE; switching to polling" in the browser console. Nothing needs configuring.

## Passing the host role

The host can press **👑** next to another human player (in the lobby, or in the Players panel during a game) to make them the host. Every host power moves to that player at once: settings, bots, Start, Pause and Resume, Abort, and removing players. It works even while the game is paused, and the log notes the handover. The current host shows a 👑 next to their name. Bots can't be host. The server itself keeps running on whichever computer started it.

## Removing players

The host can remove anyone else with the **✕** next to their name.

- **In the lobby,** the player is simply removed.
- **During a game,** use the Players panel (or the Players sheet on a phone) and confirm. A bot takes over that seat for the rest of the game, so nothing breaks, and the game-over screen marks it "bot took over". The removed player's link stops working; they can rejoin from the lobby once the game is over.

## Bots

In the lobby, the host can press **🤖 Add bot**, as many times as there are free seats (up to 6 players in total). Remove a bot with its ✕.

Bot strategies are chosen when the game starts, for that game's kingdom, using the strategy library in `training/` (see `training/README.md`):

- **One bot, picked at random and kept secret, plays the best strategy the library knows.** During the game every bot shows as plain 🤖, so nobody can tell which one to copy; the game-over screen marks it ⭐. If this exact kingdom was trained, that's the trained champion. Otherwise it's the instant prediction (the gradient-boosted model if `training/gbm_model.json` exists, else the linear model), checked in a few hundred quick simulated games. With fewer than 5 trained kingdoms, it plays Big Money.
- **It also trains the real winner while you play.** If the kingdom isn't in the library yet, that bot starts a quick training run in the background (the same settings as `batch.js --quick`, starting from its prediction). That usually takes 10–30 seconds on a recent Mac, using all but one core. The bot switches to the trained strategy as soon as it's ready, and the log says when; the game-over screen shows both its opening strategy and its trained one. The run is also added to the library. Set `BOT_TRAIN=0` to turn this off. On a slow computer, use a smaller run, for example `BOT_TRAIN_ARGS="--pool 20 --pairs 6"`.
- **Every other bot explores.** It samples its own buy menu from the model's buy probabilities: likely cards usually make it in, and unlikely ones sometimes do. It also jitters copy counts, which cards rank above Gold, and when it starts buying Duchies and Estates. No two bots get the same menu.

Bots move one step at a time with a short pause (`BOT_DELAY=650` ms by default; for example, run `BOT_DELAY=300 node server.js` to speed them up). Their strategies are revealed on the game-over screen. Victory thresholds are learned in 2-player games, so with more players they're applied to the Province pile scaled down to 8.

## How to play

- Whoever creates the game is the **host**. The host picks the 10 kingdom cards (or clicks Randomize) and starts the game.
- Everyone starts with 7 Copper and 3 Estates. On your turn:
  1. **Action phase:** click Action cards in your hand to play them. You start with 1 Action.
  2. **Buy phase:** play your treasures (**Play all treasures**), then click a highlighted card in the supply to buy it. You start with 1 Buy.
  3. Click **End turn**. Your hand and played cards are discarded, and you draw 5 new cards.
- When a card asks you to choose, a blue bar appears at the top. Select cards in your hand (or a pile in the supply), then confirm.
- **The game ends** when the Province pile is empty or any 3 supply piles are empty. The player with the most VP wins. If VP is tied, the player who took fewer turns wins.
- If you close or refresh your tab, just open the game's link again to rejoin with your hand intact.
- The host can **Abort** a game at any time to send everyone back to the lobby.
- **My deck:** click **📚 My deck** (or press D) to see every card you own and where it is. The draw pile shows counts only; its order stays hidden.
- **Rules:** click **Rules** (in the lobby or during a game) for a full how-to-play guide and a reference for every card.
- **Take back (always on):** while an Action card is waiting for you to choose something, press **↶ Take back** to return it to your hand and get your Action back. This works only if the card hasn't drawn or revealed cards or affected another player yet.
- **Undo:** the host can tick **Allow undo** in the lobby. You can then take back plays and buys from your current turn. Moves that drew or revealed cards, or affected other players, can't be undone.
- **Keyboard shortcuts (desktop):** `T` plays all treasures, `A` ends actions, `E` ends your turn, `U` or Cmd/Ctrl+Z undoes, and `Enter` confirms a choice.
- **On phones:** tap a supply pile to see the full card, then tap Buy. Your hand stays docked at the bottom; scroll it sideways. Use the Log and Details chips at the top to see what happened and everyone's deck counts. Your phone vibrates when your turn starts (Android).

## Files

- `server.js`: HTTP server. It sends live updates with Server-Sent Events, so no websocket library is needed.
- `game.js`: the rules engine and all card definitions. Each card's effect is a small function, so new cards are easy to add here.
- `bots.js`: bot seats for live games (choosing strategies from the library and playing their moves).
- `public/index.html`: the whole browser client.
- `public/art/`: 16×16 pixel-art images for each card. These are generated by `tools/make_art.py` (needs `pip install pillow`); edit a sprite grid there and re-run it to change the art.
