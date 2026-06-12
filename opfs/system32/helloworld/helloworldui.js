import { FoxUI } from 'http://localhost:8080/opfs/system32/foxinit-desktop/foxui.js'

export default class HelloWorldUi extends FoxUI {
   static innerHtml = '<content></content>'
   static css = `
content {
   display: block;
   height: 100%;
   background-color: white;
}
`

   constructor(args) {
      super(args)
   }

   onuitask = (event) => {
      console.log(event)
   }
}
