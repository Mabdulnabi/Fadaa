# Plugins

An extra that a person adds only if they want it, and can take away again. Each one is a single
signed file (`.nvp`): a manifest, and a signature over it. A file that has been changed, or that
somebody else signed, is refused — whether it came from the catalogue or off a disk.

A plugin of this generation carries **what**, not **how**. The manifest says what the plugin is
and what it is allowed to bring with it; the island itself does the work for each `kind`. That is
deliberate: nothing here runs code that arrived from outside, so adding a plugin can never be a
way to get code onto somebody's machine.

## What is here

```
plugins/
  quran-radio/        manifest, with the stations it carries
  quran-radio.nvp     the signed bundle, built from it
  tasks/
  tasks.nvp
  research-memory/
  research-memory.nvp
  fadaa-link/
  fadaa-link.nvp
```

The `.nvp` next to each folder is what the app embeds. The folder holds the manifest it was built
from, which is the thing to edit.

## Adding one

1. **A folder and a manifest.** `id` is lowercase letters, digits and dashes; `version` is three
   numbers; `kind` says which behaviour the island should turn on.

   ```json
   {
     "id": "research-memory",
     "name": "Research Memory",
     "kind": "research-log",
     "version": "1.0.0",
     "description": "One line, under 160 characters",
     "settings": []
   }
   ```

2. **Teach the checker the kind.** `nova-services/src/plugins.rs`, in `check_bundle`. A kind that
   carries content validates it here and returns it; a kind that only switches something on
   returns an empty map. Anything the checker does not recognise is refused, so this step is what
   makes a kind exist at all.

3. **Sign it.** The private key is never in this repository.

   ```sh
   FADAA_KEY=~/.fadaa/signing/fadaa-ed25519-private.pem \
     node scripts/sign.js plugin nova-next/plugins/<id>/manifest.json nova-next/plugins/
   mv nova-next/plugins/<id>-<version>.nvp nova-next/plugins/<id>.nvp
   ```

4. **Ship it with the app, if it is a built-in.** `RESEARCH_ID` and `RESEARCH_BUNDLE` in
   `plugins.rs` are the pattern, and `BUILTINS` is the list. A built-in arrives installed and on,
   and stays removed once somebody removes it.

5. **Give it its page.** In the panel, a tab in `ui/src/App.jsx`: `PLUGIN_PAGES` says which plugin
   a tab belongs to and which tab it comes after. The tab is there only while the plugin is, which
   is the point — a tab for something that has been removed is a dead end.

## Research Memory

The first plugin that is more than a switch. What it is for, and why it is shaped the way it is,
is written at the top of `ui/src/lib/decisions.js`; the short version is that a research decision
log is only worth having if writing one down costs a sentence, and only worth showing to anyone if
it can demonstrate it was not rewritten afterwards.

## فضاء Link

Text and files between the devices on one local network. The plugin itself is a switch and
nothing more — no addresses, no keys, no devices — because the whole of it is the app's: the
transport is `nova-services/src/link.rs`, the window is `prefs::Kind::Link`, and the keys live in
`link.json` in the data folder, never in a bundle anyone could hand around.

Removing it is meant to be complete. `set_active(false)` drops the session, clears what was found
on the network and stops answering the socket; the window closes with it, the island's tab goes,
and so does the Settings page. The paired keys stay in `link.json` — installing it again should
not mean reading six digits off two screens a second time — and nothing can use them while the
plugin is off.
