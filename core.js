import {
   NotImplementedError,
   FileNotFoundError,
   PathNotTraversableError,
   ResourceNotLoadedError,
   ProcessNotRunningError,
   SyscallResultOk,
   SyscallResultErr,
   fs_mode,
   fs_type,
   ResourceDescriptor,
   Resource,
   Path,
   FileDescriptor,
   FoxosError,
   SyscallResultFrom,
} from 'foxos/foxos.js'
/** @import { Descriptor, FileMode, FileType } from 'foxos/foxos.js' */

import {
   ProcessDescriptor,
   OSProcess,
   process_result,
   Process,
} from 'foxos/process.js'
/** @import { OsInterface } from 'foxos/types/process.js' */

import {
   iterUntilAsync,
   dataURItoBlob,
   reduceForAsync,
   traverse_dir,
} from './lib.js'

import * as WebComponents from 'foxos/components.js'
/** @import { CustomElement } from 'foxos/components.js' */

//@ts-ignore
/** @import { FileStat, System, Syscall } from 'foxos/types/syscall.js' */
//@ts-ignore
/** @import { ComponentDefinition } from 'foxos/types/components.js' */

import {
   path_tests,
   fs_tests
} from './test.js'

import dataset from './dataset.json' with { type: 'json' }

const search_params = new URLSearchParams(window.location.search)

/**
 * @constant
 * @type {ComponentDefinition}
 */
const dom_environment_element = {
   name: 'foxos-environment',
   html: `
      <div class="environment">
         <section class="display active">
            <slot></slot>
         </section>
         <section class="console">
            <slot name="console"></slot>
         </section>
      </div>
      `,
   style: `
      .environment {
         margin: 0;
         padding: 0;
         height: 100%;
      }
      .active {
         z-index: 1 !important;
      }
      .display {
         position: absolute;
         left: 0;
         top: 0;
         right: 0;
         bottom: 0;
         z-index: 0;
      }
      .console {
         position: absolute;
         left: 0;
         top: 0;
         right: 0;
         bottom: 0;
         z-index: 0;
      }
      .console.active {
         bottom: 200px;
         border-bottom: 2px solid lightgrey;
      }
      `,
   events: [
      {
         target: 'window',
         event: 'keydown',
         /** @type {function(HTMLElement, KeyboardEvent): void} */
         callback: function (element, event) {
            switch (event.key) {
               case '`': {
                  if (event.ctrlKey) {
                     for (let e of element.shadowRoot.querySelector('.environment').children) {
                        if (e.classList.contains('active'))
                           e.classList.remove('active')
                        else
                           e.classList.add('active')
                        system.console.focus_on_input()
                        system.console.scroll_to_bottom()
                     }
                     event.stopPropagation()
                  }
               }
               default: { }
            }
         }
      }
   ]
}

/** @param {Map<number, any>} map */
function next_smallest_id_for(map) {
   if (map.size == 0) return 1
   const ids = new Set(map.keys())
   for (let id = 1; id <= ids.size + 1; id++)
      if (!ids.has(id))
         return id
}

/**
 * @constant
 * @type {System}
 */
const system = {
   // @ts-ignore
   environment: {},
   // @ts-ignore
   console: {},
   // @ts-ignore
   fs_root: {},
   resource_cache: new Map(),
   file_cache: new Map(),
   process_cache: new Map(),

   executor: function (call, args) {
      const [c1, c2] = call.split('.')
      let func = system[c1]
      if (c2)
         func = func[c2]
      return func(args)
         .then((result) => { return SyscallResultOk(result) })
         .catch((err) => { return SyscallResultErr(err) })
   },

   /** @template {OSProcess} T */
   init: async function ({ resource }) {
      // sets up and runs init process on main thread
      const init_module = await import(resource.src)
      /** @type {T} */
      const process = new init_module.default({
         id: 1,
         owning_id: 0,
         name: init_module.name ?? 'default_init',
         resource,
         onsyscall_callback: system.executor
      })
      system.process_cache.set(process.id, process)
      process.onsysout = (channel, msg) => {
         if (channel = Process.msg.ERR)
            system.console.error(process.name, msg)
         system.console.log(process.name, msg)
      }
      process.onipcout = (target_id, data) => {
         if (system.process_cache.has(target_id)) {
            /** @type {OSProcess} */
            const target_proc = system.process_cache.get(target_id)
            target_proc.ipcin(process.id, data)
         }
      }

      process.start('')
      return process.create_descriptor()
   },

   show: function ({ element }) {
      system.environment.appendChild(element)
      return Promise.resolve()
   },

   load: async function ({ path }) {
      if (path.length == 0) {
         // means path is '/'
         throw new FoxosError('FileNotFound', {
            type: 'empty_path',
            msg: 'Cannot load empty path!'
         })
      }

      // will gracefully handle path.traversal being an empty array
      const trailing_dir = await traverse_dir(system.fs_root, path.traversal)

      try {
         const handle = await trailing_dir.getFileHandle(path.target)

         const resource = new Resource(await handle.getFile())
         const descriptor = new ResourceDescriptor({
            id: next_smallest_id_for(system.resource_cache),
            name: `${crypto.randomUUID()}/${handle.name}`,
            pathstr: path.to_string(),
            src: resource.url
         })

         system.resource_cache.set(descriptor.id, { descriptor, resource })
         return descriptor
      } catch (e) {
         if (e instanceof DOMException && e.name === 'NotFoundError')
            throw new FileNotFoundError(path.to_string())
         throw e
      }
   },

   free: function ({ descriptor }) {
      switch (descriptor.type) {
         case 'resource': {
            /** @type {ResourceDescriptor} */
            // @ts-ignore
            const resource_descriptor = descriptor
            if (!system.resource_cache.has(resource_descriptor.id))
               throw new ResourceNotLoadedError()
            const resource = system.resource_cache.get(resource_descriptor.id).resource
            resource.close()
            system.resource_cache.delete(resource_descriptor.id)
         } break
         case 'file': {
            /** @type {FileDescriptor} */
            // @ts-ignore
            const file_descriptor = descriptor

         } break
         case 'process': {
            /** @type {ProcessDescriptor} */
            // @ts-ignore
            const process_descriptor = descriptor

         } break
         case 'hook': {

         } break
      }
      return Promise.resolve()
   },

   file: {
      info: async function ({ path }) {
         if (path.length == 0) {
            return {
               name: '/',
               type: fs_type.DIR,
               pathstr: path.to_string(),
               children: await Array.fromAsync(system.fs_root.keys())
            }
         }

         // will gracefully handle path.traversal being an empty array
         const trailing_dir = await traverse_dir(system.fs_root, path.traversal)

         try {
            /** @type {[string, FileSystemHandle]} */
            const [name, handle] = await iterUntilAsync(
               trailing_dir.entries(),
               ([name, _handle]) => name == path.target
            )
            return {
               name: name,
               type: handle.kind == 'directory' ? fs_type.DIR : fs_type.FILE,
               pathstr: path.to_string(),
               //@ts-ignore can safely ignore because of ternary check
               children: handle.kind == 'directory' ? await Array.fromAsync(handle.keys()) : []
            }
         } catch (e) {
            if (e instanceof DOMException && e.name === 'NotFoundError')
               throw new FileNotFoundError(path.to_string())
            throw e
         }
      },

      open: async function ({ path, options }) {
         if (path.length == 0) {
            // means path is '/'
            throw new FileNotFoundError('not a file')
         }

         // will gracefully handle path.traversal being an empty array
         const trailing_dir = await traverse_dir(system.fs_root, path.traversal)

         try {
            const handle = await trailing_dir.getFileHandle(path.target)
            const descriptor = new FileDescriptor({
               id: next_smallest_id_for(system.file_cache),
               name: path.target,
               pathstr: path.to_string(),
               mode: options.mode
            })

            system.file_cache.set(descriptor.id, { descriptor, handle })

            if (options.mode == fs_mode.READ) {
               const file = await handle.getFile()
               descriptor.reads(file.stream())
            } else { // WRITE | APPEND
               const keepExistingData = options.mode == fs_mode.APPEND
               const file = await handle.createWritable({ keepExistingData })
               descriptor.writes(file)
            }

            return descriptor
         } catch (e) {
            if (e instanceof DOMException && e.name === 'NotFoundError')
               throw new FileNotFoundError(path.to_string())
            throw e
         }
      },

      kill(path) {
         return Promise.resolve()
      }
   },

   proc: {
      info: async function ({ process_id }) {
         if (system.process_cache.size > 0 && system.process_cache.has(process_id))
            return system.process_cache.get(process_id).descriptor
         throw new ProcessNotRunningError()
      },

      open: async function ({ parent_id, resource, options: { name = 'unnamed_proc', argstr = '' } = {} }) {
         const process = new OSProcess({
            id: next_smallest_id_for(system.process_cache),
            owning_id: parent_id,
            name,
            resource,
            onsyscall_callback: system.executor
         })
         system.process_cache.set(process.id, process)


         /** @type {OSProcess} */
         const parent = system.process_cache.get(parent_id)
         // send child process sysout to parent through IPC to avoid fucking with sysin
         process.onsysout = (channel, msg) => {
            parent.ipcin(process.id, {
               child_sysout_hook: true,
               proc_info: {
                  id: process.id,
                  name: process.name,
                  state: process.state.value,
               },
               channel,
               msg
            })
         }
         process.onipcout = (target_id, data) => {
            if (system.process_cache.has(target_id)) {
               /** @type {OSProcess} */
               const target_proc = system.process_cache.get(target_id)
               target_proc.ipcin(process.id, data)
            }
         }
         process.start(argstr)
         return process.create_descriptor()
      },

      kill: function ({ process_id }) {
         return Promise.resolve()
      },

      list: function () {
         return Promise.resolve([...system.process_cache.values().map((p) => p.create_descriptor())])
      },
   },

   virt: {
      load: function ({ name, url }) {
         const resource = Object.create(Resource)
         const descriptor = new ResourceDescriptor({
            id: next_smallest_id_for(system.resource_cache),
            name: `virtual/${name}`,
            pathstr: '<virtual>',
            src: url
         })
         system.resource_cache.set(descriptor.id, { descriptor, resource })
         return Promise.resolve(descriptor)
      },
   }
}

export class SystemConsole {
   /** @type {Array<ComponentDefinition>} */
   components = [
      {
         name: 'system-console',
         html: '<div><span></span><ul role="list"><slot></slot></ul><slot name="input"></slot></div>',
         style: `
            div {
               margin: 0;
               padding: 0;
               height: 100%;
               width: 100%;
               display: flex;
               flex-direction: column;
               background-color: rgba(0,0,0,0.75);
            }
            ul {
               list-style: none;
               margin: 0;
               padding: 0;
               width: 100%;
               flex-basis: content;
               overflow-y: auto;
            }`,
         accessors: [
            {
               target: 'ul',
               name: 'viewport'
            }
         ]
         /*
         span {
            display: block;
            flex-grow: 1;
         }
         */
      },
      {
         name: 'system-console-result',
         html: '<li><pre><slot></slot></pre></li>',
         style: `
            li {
               list-style: none;
               width: 100%;
               color: white;
               font-family: monospace;
            }
            pre {
               margin: 0;
               padding: 0;
               white-space: pre-wrap;
               white-space: -moz-pre-wrap;
               white-space: -pre-wrap;
               white-space: -o-pre-wrap;
               word-wrap: break-word;
            }
            .error {
               background-color: rgba(190, 0, 0, 0.8);
            }`
      },
      {
         name: 'system-console-input',
         html: `
            <div>
               <span><slot></slot></span>
               <input type="text" id="console-input" autocapitalize="off"/>
            </div>
            `,
         style: `
            div {
               width: 100%;
               height: 20px;
               line-height: 20px;
               border-top: 2px solid grey;
               color: white;

               display: flex;
               align-content: stretch;
            }
            input {
               border: none;
               background-image: none;
               background-color: transparent;
               color: white;
               font-family: monospace;

               -webkit-box-shadow: none;
               -moz-box-shadow: none;
               box-shadow: none;
               margin: 0;
               padding: 0;

               caret-shape: underscore;
               flex-grow: 1;
            }
            input:focus {
               outline: none;
            }
            span {
               flex-basis: content;
               font-family: monospace;
               padding-right: 0.5rem;
            }
            `,
         events: [
            {
               target: '#console-input',
               event: 'keydown',
               /** @param {KeyboardEvent} event */
               callback: function (element, event) {
                  switch (event.key) {
                     case 'Enter': {
                        /** @type {HTMLInputElement} */
                        // @ts-ignore
                        const input_element = event.target
                        element.context_obj.on_input(input_element.value)
                        input_element.value = ''
                        event.stopPropagation()
                     }
                     default: { }
                  }
               }
            }
         ],
         accessors: [
            {
               target: 'input',
               name: 'inputTextElement'
            }
         ]
      }
   ]

   get name() {
      return 'system_console'
   }

   /** @type {boolean} */
   #allow_input = false
   get allow_input() {
      return this.#allow_input
   }
   set allow_input(value) {
      if (value && !this.#allow_input) {
         // add input
         this.htmlElement.appendChild(this.inputElement)
         this.#allow_input = true
      }
      else if (!value && this.#allow_input) {
         // remove input
         this.htmlElement.removeChild(this.inputElement)
         this.#allow_input = false
      }
   }

   get prompt() {
      return this.inputElement.textContent
   }
   set prompt(value) {
      this.inputElement.textContent = value
   }

   constructor() {
      // register custom components
      this.components.forEach(def => {
         console.log(`registering ${def.name}`)
         WebComponents.register_component(def)
      })

      this.htmlElement = WebComponents.component('system-console', {
         slot: 'console'
      })
      this.inputElement = WebComponents.component('system-console-input', {
         context_obj: this,
         slot: 'input'
      })
   }

   scroll_to_bottom() {
      const viewport = this.htmlElement.accessor.viewport()
      viewport.scrollTo(0, viewport.scrollHeight)
   }

   focus_on_input() {
      this.inputElement.accessor.inputTextElement().focus()
   }

   on_input(str) {
      if (str) {
         this.allow_input = false
         //this.main(str)
      }
   }

   printf(msg, styleclass = undefined) {
      let console_result = document.createElement('system-console-result')
      if (styleclass)
         console_result.shadowRoot.children.item(0).classList.add(styleclass)
      console_result.textContent = msg
      this.htmlElement.appendChild(console_result)
      this.scroll_to_bottom()
   }

   log(catagory, message) {
      this.printf(`[${catagory}]:${performance.now()}:${message}`)
      console.log(`[${catagory}]:${message}`)
   }

   error(catagory, message) {
      this.printf(`[err@${catagory}]:${performance.now()}:${message}`, 'error')
      console.error(`[${catagory}]:${message}`)
   }

   fatal(catagory, message) {
      this.printf(`fatal error occured -> [${catagory}] :: @${performance.now()}ms\n> ${message}`, 'error')
      console.error(`[fatal]::[${catagory}]${message}`)
      throw new Error('panic')
   }
}

/*
navigator.serviceWorker.addEventListener('message', (event) => {
   // @type {import('./importmap.js').ImportMapSignal}
   const signal = event.data
   if (signal.from == 'foxos.importmapworker' && signal.type == 'ack')
      // serviceworker ready
      resolve()
})
*/
async function register_importmap_worker() {
   return new Promise(async (resolve) => {
      if ('serviceWorker' in navigator) {
         const worker = await navigator.serviceWorker.register('./importmap.js', { scope: './foxos/' })
         if (worker.installing) {
            console.log('Service worker installing')
         } else if (worker.waiting) {
            console.log('Service worker installed')
         } else if (worker.active) {
            console.log('Service worker active')
         }
         resolve()
      }
   })
}

/// boot ///
async function boot() {
   //await register_importmap_worker()
   // create DOM environment
   WebComponents.register_component(dom_environment_element)
   document.body.innerHTML = ''
   system.environment = document.createElement('foxos-environment')
   document.body.appendChild(system.environment)
   console.log('created foxos environment')

   system.console = new SystemConsole()
   system.environment.appendChild(system.console.htmlElement)
   system.console.log('boot', 'starting foxboot')
   system.console.log('boot', 'initialized console')

   const storage_root = await initstorage()
   system.fs_root = await initfs(storage_root, search_params.has('reset'))
   system.console.log('fs', '[ok] filesytstem initialized')

   if (search_params.has('testmode')) {
      system.console.log('debug', 'test mode enabled')
      //const mock_fs_root = await initmockfs(storage_root)
      //system.fs_root = mock_fs_root
      //system.console.log('debug', '[warn] mocked filesystem overlayed, changes will not be persisted')

      // run tests
      let test_results = path_tests()
      test_results = test_results.concat(await fs_tests())

      if (test_results.some((result) => !result.pass)) {
         system.console.error('debug', 'some tests failed, stopping boot!')
         system.console.fatal('debug', '')
      } else {
         system.console.log('debug', '[ok] all tests passed, resuming boot...')
      }
   }

   system.console.log('boot', 'boot ok!')

   //const init_resource = await system.virt.load({ name: 'default_init', url: 'http://localhost:8080/foxinit/desktop.js' })
   const init_resource = await system.load({ path: new Path('/boot/foxinit.js') })
   const init_descriptor = await system.init({ resource: init_resource })
   system.console.log('boot', `[ok] init running as proc(${init_descriptor.id})`)

   console.log(system)
}

/// filesystem ///
/**
 * @returns {Promise<FileSystemDirectoryHandle>}
 */
async function initstorage() {
   system.console.log('opfs', 'requesting storage...')
   const storagemanager = navigator.storage
   const persistent = await storagemanager.persist()
   if (persistent)
      system.console.log('opfs', '[ok] persistence allowed')
   else
      system.console.error('opfs', 'storagemanager cannot persist!')
   const fs_root = await storagemanager.getDirectory()
   system.console.log('opfs', '[ok] requested storage given at "/"')
   return fs_root
}

/**
 * @param {FileSystemDirectoryHandle} fs_root - root directory to init fs in
 * @param {boolean} force_reset - flag to force clearing of existing storage
 * @returns {Promise<FileSystemDirectoryHandle>}
 */
async function initfs(fs_root, force_reset = false) {
   //check if fs needs to be loaded (first boot or on storage deletion)
   const storage_usage = await navigator.storage.estimate()
   system.console.log('fs', `using ${storage_usage.usage} bytes on disk (estimated)`)
   // something exists in storage, check filesystem layout for basic directories
   /** @type {Array<string>} */
   const fs_entries = await Array.fromAsync(fs_root.keys())
   const fs_exists = ['boot', 'desktop', 'system32'].every(dir => fs_entries.includes(dir))
   if (fs_exists)
      system.console.log('fs', 'existing filesystem detected')

   if (force_reset || !fs_exists) {
      if (force_reset)
         system.console.log('fs', 'forcing restart of boot directories. resetting...')
      else
         system.console.log('fs', 'required boot directories not discovered, possible corrupted disk! resetting...')
      // not all three required directories exist, clear storage and refresh
      // TODO: figure out why this isnt working
      // UPDATE: it is! (i checked)
      //system.console.err('fs', 'deletion status unsure, filesystem state unknown!')
      for await (let name of fs_entries) {
         try {
            await fs_root.removeEntry(name, { recursive: true })
         } catch (e) {
            system.console.error('fs', `failed to remove directory <${name}>!`)
            system.console.fatal('fs', 'failed deletion of existing opfs entries!')
         }
      }
      // TEMP: initial storage is set up from this file, but later i
      // might fetch the required resources. not sure yet.
      fs_root = await layout_default_fs(fs_root)
   }

   return fs_root
}

/**
 * @param {FileSystemDirectoryHandle} fs_root - root directory to layout default structure in
 * @returns {Promise<FileSystemDirectoryHandle>}
 */
async function layout_default_fs(fs_root) {
   /**
    * @param {object} item
    * @param {FileSystemDirectoryHandle} at
    */
   async function create_with_children_at(item, at) {
      if (item.type == 'dir') {
         let dir = await at.getDirectoryHandle(item.name, { create: true })
         for (let child of item.children) {
            await create_with_children_at(child, dir)
         }
      } else {
         let file = await at.getFileHandle(item.name, { create: true })
         let writer = await file.createWritable()
         if (item.content.type == 'text') {
            await writer.write({ type: 'write', data: item.content.data })
         } else if (item.content.type == 'resource') {
            // TODO: make this not shit
            let data_key = item.content.data.split(':')[1]
            let dataurl = dataset.resources.find((resource) => resource.key == data_key).data
            await writer.write({ type: 'write', data: dataURItoBlob(dataurl) })
         } else if (item.content.type == 'fetch') {
            let result = await fetch(item.content.data)
            let contents = await result.blob()
            await writer.write({ type: 'write', data: contents })
         }
         await writer.close()
      }
   }
   // use `layout` above to create filesystem framework
   system.console.log('fs', 'recursing default directory tree...')
   for await (let item of dataset.filesystem.default_layout) {
      await create_with_children_at(item, fs_root)
   }

   return fs_root
}

boot()