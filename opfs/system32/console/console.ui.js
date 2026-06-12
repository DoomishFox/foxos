import { FoxUI } from 'http://localhost:8080/opfs/system32/foxinit-desktop/foxui.js'

export default class ConsoleUi extends FoxUI {
   static innerHtml = '<content></content>'
   static css = `
content {
   display: block;
   height: 100%;
   background-color: rgb(47, 47, 47);
}
`

   constructor(args) {
      super(args)
   }

   onuitask = (event) => {
      console.log(event)
   }
}
