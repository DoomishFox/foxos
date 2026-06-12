import { OSProcess, Process, ProcessDescriptor } from "foxos/process.js";
import * as WebComponents from "foxos/components.js";
import { ResourceDescriptor, Path, SyscallResultFrom } from "foxos/foxos.js";
/** @import { AsyncSyscallResult, Syscall } from 'foxos/types/syscall' */
/** @import { ComponentDefinition } from 'foxos/types/components' */

/**
 * WebComponent for the Foxos Window element. Windows are never interacted with by the user so it's safe
 * to just make this a webcomponent and ignore abstraction complexity.
 */
export class FoxosWindow extends WebComponents.CustomElement {
   static innerHtml = ({ title, size, position }) => `
<main class="window-chrome" style="left: ${position.x}px; top: ${position.y}px;">
   <header class="title">
      <span class="title-text">${title}</span>
      <button class="minimize">_</button>
      <button class="close">x</button>
   </header>
   <section class="content" style="height: ${size.h}px; width: ${size.w}px;">
      <slot></slot>
   </section>
   <div class="resize-handle"></div>
</main>
`
   static css = `
.window-chrome {
   position: absolute;
   background-color: transparent;
   border: 2px solid black;
}
/* .window-chrome.active {
   box-shadow: 0.5rem 0.5rem rgba(0, 0, 0, 0.25);
} */
.resize-handle {
   position: absolute;
   right: 0;
   bottom: 0;
   width: 10px;
   height: 10px;
   cursor: se-resize;
}
.is-resizing {
   user-select: none !important;
}
.title {
   background-color: black;
   color: darkgrey;
   height: 20px;
   border-bottom: 2px solid darkgrey;
   font-family: monospace;
   user-select: none;
   display: flex;
}
.active > .title {
   border-bottom: 2px solid lightgrey;
   color: white;
}
section {
   user-select: none;
}
.active > section {
   user-select: unset;
}
span {
   flex-grow: 1;
   padding: 0 5px;
}
button {
   background-color: black;
   color: white;
   border: unset;
   flex-basis: content;
   padding: 0 3px;
}
button:hover {
   background-color: blue;
}
button:focus {
   outline: none;
}
.minimize {
   /* background-color: darkgrey; */
}
.close {
   background-color: red;
}
`

   /** @type {number} */
   window_id

   /** @type {number} */
   owning_id

   /** @type {string} */
   #title
   get title() { return this.#title }
   set title(value) {
      this.#htmlAccessors.titleText.textContent = value
      this.#title = value
   }

   get size() { return { h: this.#height, w: this.#width } }
   set size(value) {
      this.height = value.h
      this.width = value.w
   }

   /** @type {number} */
   #height
   get height() { return this.#height }
   set height(value) {
      this.#htmlAccessors.content.style.height = `${value}px`
      this.#height = value
   }

   /** @type {number} */
   #width
   get width() { return this.#width }
   set width(value) {
      this.#htmlAccessors.content.style.width = `${value}px`
      this.#width = value
   }

   get position() { return { x: this.#x, y: this.#y } }
   set position(value) {
      this.x = value.x
      this.y = value.y
   }

   /** @type {number} */
   #x
   get x() { return this.#x }
   set x(value) {
      this.#htmlAccessors.windowChrome.style.left = `${value}px`
      this.#x = value
   }

   /** @type {number} */
   #y
   get y() { return this.#y }
   set y(value) {
      this.#htmlAccessors.windowChrome.style.top = `${value}px`
      this.#y = value
   }

   #active
   get active() { return this.#active }
   set active(value) {
      if (value == this.#active) return
      if (value) this.#htmlAccessors.windowChrome.classList.add('active')
      else this.#htmlAccessors.windowChrome.classList.remove('active')
      // promote this window
      this.#windowevent('activated')
      this.#active = value
   }

   #htmlAccessors = {}

   #message_channel
   get message_port() { return this.#message_channel.port1 }

   #request_promotion_callback

   /**
    * @param {object} args
    * @param {number} args.id
    * @param {number} args.owning_id
    * @param {string} args.title
    * @param {{h: number, w: number}} args.size
    * @param {{x: number, y: number}} args.position
    * @param {MessageChannel} args.message_channel
    * @param {() => void} args.request_promotion_callback
    */
   constructor({
      id,
      owning_id,
      title = 'new window',
      size = { h: 350, w: 600 },
      position = { x: 100, y: 100 },
      message_channel,
      request_promotion_callback
   }) {
      super()
      this.#message_channel = message_channel
      this.#message_channel.port1.onmessage = (/** @type {MessageEvent} */ event) => {
         // only check for windowevents. uievents will be checked in content code
         if (event.data.type === 'windowtask') this.#pre_onwindowtask(event.data)
      }
      this.window_id = id
      this.owning_id = owning_id
      this.#title = title
      this.#height = size.h
      this.#width = size.w
      this.#x = position.x
      this.#y = position.y

      this.#active = false
      this.#request_promotion_callback = request_promotion_callback


      this.attachShadow({ mode: 'open' })
      this.shadowRoot.innerHTML = FoxosWindow.innerHtml({
         title,
         size,
         position
      })
      let stylesheet = new CSSStyleSheet()
      stylesheet.replaceSync(FoxosWindow.css)
      this.shadowRoot.adoptedStyleSheets = [stylesheet]

      // this is probably the worst way to do this but it will have to do for now because i just want
      // to migrate to using this class instead of the old FoxosWindow
      this.#htmlAccessors.title = this.shadowRoot.querySelector('.title')
      this.#htmlAccessors.titleText = this.shadowRoot.querySelector('.title-text')
      this.#htmlAccessors.windowChrome = this.shadowRoot.querySelector('.window-chrome')
      this.#htmlAccessors.content = this.shadowRoot.querySelector('.content')
      this.#htmlAccessors.resizeHandle = this.shadowRoot.querySelector('.resize-handle')
      this.#htmlAccessors.close = this.shadowRoot.querySelector('.close')

      window.addEventListener('mouseup', (_e) => {
         if (!this.#active)
            return
         window.removeEventListener('mousemove', this.#event_handlers.move)
         window.removeEventListener('mousemove', this.#event_handlers.resize)
      })
      this.#htmlAccessors.title.addEventListener('mousedown', (/** @type {MouseEvent} */ event) => {
         if (event.buttons == 1)
            window.addEventListener('mousemove', this.#event_handlers.move)
      })
      this.#htmlAccessors.resizeHandle.addEventListener('mousedown', (/** @type {MouseEvent} */ event) => {
         if (event.buttons == 1)
            window.addEventListener('mousemove', this.#event_handlers.resize)
      })
      this.#htmlAccessors.close.addEventListener('click', (_e) => {
         this.#windowevent('close')
      })
      this.addEventListener('mousedown', this.task.promote)
   }
   #event_handlers = {
      move: (/** @type {MouseEvent} */ event) => { this.task.move(event.movementX, event.movementY) },
      resize: (/** @type {MouseEvent} */ event) => { this.task.resize(event.movementY, event.movementX) }
   }

   #windowevent(type, data = {}) {
      this.#message_channel.port1.postMessage({
         type: 'windowevent',
         windowevent: type,
         ...data
      })
   }

   #pre_onwindowtask = (event) => {
      if (event.windowtask in this.task)
         this.task[event.windowtask](event.data)
      this.onwindowtask(event)
   }
   /** @type {(event: object) => void} */
   onwindowtask = (_event) => { }

   task = {
      move: (x_offset, y_offset) => {
         this.x = this.#x + x_offset
         this.y = this.#y + y_offset
      },

      resize: (h_offset, w_offset) => {
         this.height = this.#height + h_offset
         this.width = this.#width + w_offset
      },

      promote: () => {
         if (!this.active) this.#request_promotion_callback()
      },

      rename: (name) => {
         this.title = name
      }
   }
}

/** @template {WebComponents.CustomElement} T */
export default class FoxosDesktop extends OSProcess {
   /** @type {Array<ComponentDefinition>} */
   static components = [
      {
         name: 'desktop-interface',
         html: `
            <div class="bg">
               <div class="toolbar">
                  <span>fox os</span>
                  <span class="clock" id="clock">hh</span>
               </div>
               <ul class="icon-list">
                  <slot name="icons"></slot>
               </ul>
               <slot></slot>
            </div>
            `,
         style: `
            ul {
               list-style: none;
               margin: 0;
               padding: 0;
            }
            .bg {
               background-color: blue;
               margin: 0;
               padding: 0;
               height: 100%;
            }
            .toolbar {
               background-color: black;
               color: white;
               padding: 0 5px 0 5px;
               border-bottom: 2px solid lightgrey;
               height: 20px;
               display: flex;
               flex-direction: row;
               justify-content: space-between;
               font-family: monospace;
               user-select: none;
            }
            `,
         on_connected: function (element) {
            function startTime() {
               const today = new Date()
               let h = today.getHours()
               let m = today.getMinutes()
               let s = today.getSeconds()
               m = checkTime(m)
               s = checkTime(s)
               element.shadowRoot.getElementById('clock').textContent = h + ":" + m + ":" + s
               setTimeout(startTime, 1000)
            }
            function checkTime(i) {
               if (i < 10) { i = "0" + i }  // add zero in front of numbers < 10
               return i
            }
            startTime()
         }
      },
      {
         name: 'desktop-icon',
         html: `<li><img src=""/><span><slot></slot></span></li>`,
         style: `
            li {
               color: white;
               list-style: none;
               height: 64px;
               width: 64px;
               margin: 20px;
               padding: 0;
               display: inline-block;
               text-align: center;
               user-select: none;
               font-family: monospace;
            }
            img {
               width: 50px;
               margin: 0 auto;
               object-fit: contain;
               image-rendering: crisp-edges;
            }
            span {
               height: 20px;
               padding: 0 5px;
               background-color: black;
            }
            `,
         attributes: [
            ['imgsrc', {
               target: 'img',
               setter: 'src'
            }]
         ],
         events: [
            {
               target: 'li',
               event: 'dblclick',
               callback: async function (element, event) {
                  /** @type {FoxosDesktop} */
                  const desktop = element.context_obj
                  desktop.run(element.attributes['exctarget'].value, element.attributes['excarg'].value)
                  /*
                  const exctarget = new Path(element.attributes['exctarget'].value)
                  let resource = await syscall.load(exctarget)
                  let proc = await syscall.proc(
                     100,
                     'desktop-console',
                     resource
                  )
                  let excarg = element.attributes['excarg'].value
                  console.log(excarg)
                  //proc.start(excarg)
                  */
               }
            }
         ]
      },
   ]

   /** @type {T} */
   htmlElement

   /** @type {Map<number, FoxosWindow>} */
   windows

   /** @type {FoxosWindow} */
   #active_window
   get active_window() { return this.#active_window }
   set active_window(value) {
      if (this.#active_window)
         this.#active_window.active = false
      this.#active_window = value
      this.#active_window.active = true
   }

   /** @type {Map} */
   iconsrc_cache

   /** @type {(buffer: string) => void} */
   sysin = (buffer) => {
   }

   /** @type {(id: number, data: object) => void} */
   ipcin = (source_id, data) => {
      if ('child_sysout_hook' in data) {
         // in this case i just want to dump all child proc sysouts to sysout
         // this will likely change in the future, this will have to get sorted by process and logged somewhere
         this.onsignal.sysout({
            type: '',
            from: '',
            channel: data.channel,
            msg: `[${data.proc_info.name}(${source_id})]: ${data.msg}`
         })
      }
      if ('foxos_desktop_ctrlcode' in data) {
         // these are IPC messages sent to the foxos desktop from user programs
         const [c1, c2] = data.call.split('.')
         let cfunc = this.ipcctrl[c1]
         if (c2)
            cfunc = cfunc[c2]
         data.args.owning_id = source_id
         cfunc(data.args)
      }
   }

   /**
    * @param {object} args
    * @param {number} args.id ID to be used by the process. ID **WILL NOT** be automatically generated.
    * @param {number} args.owning_id ID of owning (parent) process.
    * @param {string} args.name Process name doesn't really matter much, but you must provide at least something.
    * @param {ResourceDescriptor} args.resource
    * @param {(call: string, args: object) => AsyncSyscallResult<any>} args.onsyscall_callback Callback async function providing the name and args of the called syscall.
   */
   constructor(args) {
      args.name = 'foxinit'
      super({
         ...args,
         onsyscall_callback: async (call, callback_args) => SyscallResultFrom(await args.onsyscall_callback(call, callback_args), {
            proc_id: 1,
            during: 'syscall:result',
            msg: call,
         })
      }, false)

      // register custom components
      customElements.define('desktop-window', FoxosWindow)
      /** @type {Array<ComponentDefinition>} */
      // @ts-ignore
      const components = this.constructor.components
      components.forEach(def => WebComponents.register_component(def))

      this.windows = new Map()
      this.iconsrc_cache = new Map()
   }

   /**
    * @param {string} argstr 
    * @returns {Promise<number>}
    */
   async start(argstr = '') {
      this.log('', 'loading desktop environment...')

      this.htmlElement = WebComponents.component('desktop-interface')
      this.syscall('show', { element: this.htmlElement })


      const console_resource = await this.syscall('load', { path: new Path('/system32/console/console.js') })
      const console = await this.syscall('proc.open', {
         parent_id: this.id,
         resource: console_resource.unwrap(),
         options: { name: 'console' }
      })

      //const test_resource_dup = (await this.syscall('load', { path: new Path('/system32/helloworld/helloworld.js') })).unwrap()
      //const test_dup = await this.syscall('proc.open', { parent_id: 1, resource: test_resource_dup, options: { name: 'helloworld2' } })

      //const proc_resource = await this.syscall('virt.load', { name: 'proc_program', url: 'http://localhost:8080/resources/proc.js' })
      //const proc_descriptor = await this.syscall('proc.open', { parent_id: 1, resource: proc_resource.unwrap(), options: { name: 'proc', argstr: '-v' } })


      //await this.build_iconsrc_cache()
      /*
      const icons_stat = await this.syscall.stat(new Path('/desktop'))
      for (let child of icons_stat.children) {
         //let descriptor = await syscall.load(Path.join(iconsrc_path, child))
         //this.iconsrc_cache.set(id, descriptor)
         const icon_element = WebComponents.component('desktop-icon',
            {
               context_obj: this,
               slot: 'icons',
               textContent: child
            },
            {
               imgsrc: this.iconsrc_cache.get('default').src,
               exctarget: '/system32/console.js',
               excarg: `/system32/shell.js -- sh ${new Path('/desktop').append(child).to_string()}`
            }
         )
         this.htmlElement.appendChild(icon_element)
      }
         */

      // result is the promise-wrapped event listener from the underlying OSProcess class
      return this.result
   }

   ipcctrl = {
      window: {
         create: async ({ owning_id, title, size, position, content_resource }) => {
            // first create a messagechannel for communication with the owning process. that channel will be sent back
            // during the foxos_desktop_rspnscode along with the window id. all windowevents will occur through that
            // channel.
            const channel = new MessageChannel()
            const window = new FoxosWindow({
               id: this.next_smallest_window_id(),
               owning_id,
               title: title ?? 'unnamed_window',
               size: size ?? { h: 350, w: 600 },
               position: position ?? { x: 50, y: 50 },
               message_channel: channel,
               request_promotion_callback: () => {
                  this.ipcctrl.window.promote({ window_id: window.window_id })
               },
            })
            this.windows.set(window.window_id, window)

            const imported_constructor = (await import(content_resource.src)).default
            const html_name_stub = [...imported_constructor.name].map((char, idx) => {
               if (idx > 0 && /[A-Z]/.test(char)) return `-${char.toLocaleLowerCase()}`
               return char.toLocaleLowerCase()
            }).join('')

            const content_constructor = customElements.get(`foxos-proc-${html_name_stub}`) ??
               (() => { customElements.define(`foxos-proc-${html_name_stub}`, imported_constructor); return imported_constructor })()
            window.appendChild(new content_constructor({ window: window }))

            this.htmlElement.appendChild(window)
            this.active_window = window

            // process that created the window needs to know the window_id and message port
            this.onsignal.ipcout({
               type: '', from: '', id: owning_id, data: {
                  foxos_desktop_rspnscode: true,
                  window_id: window.window_id,
                  port: channel.port2
               }
            })
         },
         close: async ({ window_id }) => {
            if (this.windows.has(window_id)) {
               const window = this.windows.get(window_id)
               //await window.onclose(window)
               this.windows.delete(window_id)
               this.htmlElement.removeChild(window)
               if (this.windows.size > 0)
                  // windows always have a context object im pretty sure
                  // anyway, its a but ugly cause HTMLElement.children returns an HTMLCollection and not a list >.<
                  // @ts-ignore
                  this.ipcctrl.window.promote(this.htmlElement.querySelector('desktop-window:last-child'))
            }
         },
         promote: async ({ window_id }) => {
            if (this.windows.has(window_id)) {
               const window = this.windows.get(window_id)
               window.active = true
               this.htmlElement.removeChild(window)
               this.htmlElement.appendChild(window)
               this.active_window = window
            }
         }
      }
   }

   /**
    * @param {string} pathstr 
    * @param {string} argstr 
    * returns {Promise<ProcessDescriptor>}
    */
   async run(pathstr, argstr) {

   }

   /**
    * get smallest possible new window id
    * @returns {number}
    */
   next_smallest_window_id() {
      if (this.windows.size == 0) return 1
      const ids = new Set(this.windows.keys())
      for (let id = 1; id <= ids.size + 1; id++) {
         if (!ids.has(id))
            return id
      }
   }

   async build_iconsrc_cache() {
      this.log('desktop', 'clearing existing iconsrc cache...')
      try {
         for (let [id, descriptor] of this.iconsrc_cache.entries()) {
            //await this.syscall.free(descriptor)
            await this.syscall('free', { descriptor: descriptor })
         }
         this.iconsrc_cache.clear()
      } catch (e) {
         this.error('destop', `problem clearing cache: <${e.name}>, some icons may be unavailable`)
         throw e
      }

      this.log('desktop', 'building iconsrc cache...')
      const iconsrc_path = new Path('/system32/desktop/iconsrc')
      //const iconsrc_stat = await this.syscall.stat(iconsrc_path)
      const iconsrc_stat = await this.syscall('stat', { path: iconsrc_path })
      for (let child of iconsrc_stat.unwrap().children.filter((c) => c.endsWith('.png'))) {
         // remove file extension
         let id = child.split('.', 1)[0]
         //let descriptor = await this.syscall.load(Path.join(iconsrc_path, child))
         const descriptor = await this.syscall('load', { path: Path.join(iconsrc_path, child) })
         this.iconsrc_cache.set(id, descriptor.unwrap())
      }
      this.log('desktop', `[ok] cached ${this.iconsrc_cache.size} icons`)
   }

   /**
    * @param {string} _catagory 
    * @param {string} msg 
    */
   log(_catagory, msg) {
      this.onsignal.sysout({ type: '', from: '', channel: Process.msg.STD, msg: msg })
   }

   /**
    * @param {string} _catagory 
    * @param {string} msg 
    */
   error(_catagory, msg) {
      this.onsignal.sysout({ type: '', from: '', channel: Process.msg.ERR, msg: msg })
   }
}