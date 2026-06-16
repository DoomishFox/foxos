import {
   register_component
} from 'foxos/components.js'
import { FoxosWindow } from 'foxinit/foxinit.js'
/** @import { ComponentDefinition } from 'foxos/types/components'*/
/** @import { IFoxUI } from 'foxdesktop/types' */

/**
 * FoxUI extends HTMLElement because it gets added to the DOM as a WebComponent.
 * @implements {IFoxUI}
 */
export class FoxUI extends HTMLElement {
   /** @type {Array<ComponentDefinition>} */
   static components = []
   static innerHtml = ''
   static css = ''

   window
   message_port
   registry

   /**
    * 
    * @param {object} args
    * @param {FoxosWindow} args.window
    */
   constructor({ window }) {
      super()
      this.window = window
      this.message_port = window.message_port
      this.message_port.onmessage = (/** @type {MessageEvent} */ event) => {
         // only check for uitasks. windowtasks are checked in the window. to access them you have
         // to use the onwindowtask prop in the window
         if (event.data.type === 'uitask') this.onuitask(event.data)
      }

      //not supported in firefox yet
      //this.registry = new CustomElementRegistry()

      // register custom components
      /** @type {Array<ComponentDefinition>} */
      // @ts-ignore
      const components = this.constructor.components
      components.forEach(def => register_component(def))

      this.attachShadow({ mode: 'open' })
      //@ts-ignore
      this.shadowRoot.innerHTML = this.constructor.innerHtml ?? ''
      let stylesheet = new CSSStyleSheet()
      //@ts-ignore
      stylesheet.replaceSync(this.constructor.css ?? '')
      this.shadowRoot.adoptedStyleSheets = [stylesheet]
   }

   sysinevent = (buffer) => this.message_port.postMessage({
      type: 'sysinevent',
      buffer: buffer
   })

   uievent(type, data = {}) {
      this.message_port.postMessage({
         type: 'uievent',
         uievent: type,
         data
      })
   }

   onuitask = (task) => { }
}

export class FoxComponent extends HTMLElement {
   static innerHtml = (values) => ''
   static css = ''

   constructor(htmlTemplateValues) {
      super()
      this.attachShadow({ mode: 'open' })
      //@ts-ignore
      this.shadowRoot.innerHTML = this.constructor.innerHtml(htmlTemplateValues) ?? ''
      let stylesheet = new CSSStyleSheet()
      //@ts-ignore
      stylesheet.replaceSync(this.constructor.css ?? '')
      this.shadowRoot.adoptedStyleSheets = [stylesheet]
   }
}
