import {
   Process,
   ProcessDescriptor
} from 'http://localhost:8080/opfs/system32/foxos/process.js'
import { FoxosWindowBuilder, FoxosWindowDescriptor } from 'http://localhost:8080/opfs/system32/foxinit-desktop/foxwindow.js'
import { AsyncQueue, Path } from 'http://localhost:8080/opfs/system32/foxos/foxos.js'

export default class Console extends Process {
   /** @type {FoxosWindowDescriptor} */
   window
   /** @type {ProcessDescriptor} */
   shell

   prompt = ''

   async main(argstr = '') {
      const console_ui = await this.os.syscall('load', { path: new Path('/system32/console/console.ui.js') })
      const window = await FoxosWindowBuilder.create(this, {
         title: '[console]',
         content_resource: console_ui.unwrap()
      })
      window.onclose = this.onclose
      window.onuievent = this.onuievent
      this.window = window
      this.window.uitask('setprompt', { buffer: this.prompt })
      this.print('new console session started')

      return this.ok()
   }

   onclose = () => { }

   print(str) {
      this.window.uitask('writeline', { buffer: str })
   }

   onuievent = (event) => {
      const handler = {
         input: ({ buffer }) => {
            this.print(`${this.prompt}${buffer}`)
         }
      }
      if (event.uievent in handler)
         handler[event.uievent](event.data)
   }
}
