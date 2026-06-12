import {
   Process
} from 'http://localhost:8080/opfs/system32/foxos/process.js'
import { FoxosWindowBuilder } from 'http://localhost:8080/opfs/system32/foxinit-desktop/foxwindow.js'
import { Path } from 'http://localhost:8080/opfs/system32/foxos/foxos.js'

export default class HelloWorld extends Process {
   async main(argstr = '') {
      this.write('hello, world!')

      const hello_ui_resource = await this.os.syscall('load', { path: new Path('/system32/helloworld/helloworldui.js') })

      const window = await FoxosWindowBuilder.create(this, {
         title: 'hello world',
         content_resource: hello_ui_resource.unwrap()
      })

      window.onuievent = this.onuievent
      window.onwindowevent = (event) => {
         const handler = {
            close: function () {
               window.close()
            }
         }
         if (event.windowevent in handler)
            handler[event.windowevent](event)
      }
      //window.uitask('test', { canyoureadthis: true })

      this.write(`window_id: ${window.id}`)
      return this.ok()
   }

   onuievent = (event) => {
      console.log(event)
   }
}
