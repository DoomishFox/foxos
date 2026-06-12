# 🦊 foxos

A stunthax website designed to give you an OS-like environment in your browser entirely in VanillaJS with ES6 modules. You get a filesystem, process framework, kernel, and included applications directly in your browser tab. The idea is that every piece of application code, from the init and desktop system to the applications are locally editable and persist between reloads.

## What works

Right now the things that work are the filesystem (kind of), processes, and basic kernal components. The init system has a desktop and exposes windowing to processes with low level GUI basics available. I feel confident enough in all of this to put it on GitHub finally.

## What doesn't work

> [!IMPORTANT]
> Proper module imports are a work in progress right now. Webworkers have weird behavior around relative paths so the current workaround is to hardcode `localhost:8080` as a direct url in `import` statements. This will hopefully be fixed once I figure out how to use Service Workers.

The kernel, kind of. The kernel itself works, but only a couple syscalls are implemented properly. More syscalls will be implemented as the rest of the included applications are built.

**Working syscalls:**
- [x] `init` ()
- [x] `show` ()
- [x] `load` ()
- [x] `proc.open` ()
- [x] `proc.list` ()
- [x] `virt.load` ()

**Unstable syscalls:**
- [ ] `free` ()
- [ ] `file.info` ()
- [ ] `file.open` ()
- [ ] `file.kill` ()
- [ ] `proc.info` ()
- [ ] `proc.kill` ()

The filesystem *kind of* works in that it is there, but the syscalls to interact with it are unstable.

## Running this website

Eventually I'll host a version somewhere, but for now you can run this website with a simple webserver from the repo root directory. The one I used during development was Python's http.server.
