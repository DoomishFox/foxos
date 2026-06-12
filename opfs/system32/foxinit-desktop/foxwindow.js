import { Process } from 'http://localhost:8080/opfs/system32/foxos/process.js'

export class FoxosWindowBuilder {
   /**
    * 
    * @param {Process} process 
    * @param {object} args 
    */
   static async create(process, args) {
      process.os.sysio.ipcout(1, {
         foxos_desktop_ctrlcode: true,
         call: 'window.create',
         args
      })
      for await (const ipcin of process.os.sysio.ipcin) {
         if (ipcin.source_id == 1 && 'foxos_desktop_rspnscode' in ipcin.data) {
            /** @type {{window_id: number, port: MessagePort}} */ //@ts-ignore
            const desktop_response = ipcin.data
            return new FoxosWindowDescriptor({
               process,
               id: desktop_response.window_id,
               port: desktop_response.port
            })
         }
      }
   }
}

export class FoxosWindowDescriptor {
   /** @type {number} */
   #window_id
   get id() { return this.#window_id }

   /** @type {Process} */
   #process

   /** @type {MessagePort} */
   #window_port

   /** @param {string} value */
   set title(value) {
      this.windowtask('rename', { name: value })
   }

   constructor({ process, id, port }) {
      this.#process = process
      this.#window_id = id
      this.#window_port = port
      this.#window_port.onmessage = (event) => {
         if (event.data.type === 'sysinevent') this.#process.os.sysio.sysin.enqueue(event.data.buffer)
         else if (event.data.type === 'windowevent') this.onwindowevent(event.data)
         else if (event.data.type === 'uievent') this.onuievent(event.data)
      }
   }

   close() {
      this.#process.os.sysio.ipcout(1, {
         foxos_desktop_ctrlcode: true,
         call: 'window.close',
         args: {
            window_id: this.#window_id
         }
      })
   }

   onclose = () => { }
   onwindowevent = (event) => {
      const handler = {
         close: () => {
            this.onclose()
            this.close()
         }
      }
      if (event.windowevent in handler)
         handler[event.windowevent](event.data)
   }
   //uievents = new AsyncQueue()
   onuievent = (event) => { }

   windowtask(type, data = {}) {
      this.#window_port.postMessage({
         type: 'windowtask',
         windowtask: type,
         data
      })
   }

   uitask(type, data = {}) {
      this.#window_port.postMessage({
         type: 'uitask',
         uitask: type,
         data
      })
   }
}
