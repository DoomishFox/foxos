/** @import { EventBehavior, AttributeBehavior, ComponentDefinition } from 'http://localhost:8080/headers/types/components' */

/**
 * @template {CustomElement} T 
 * @param {string} type 
 * @param {object} [attributes] 
 * @param {object} [htmlattrs] 
 * @returns T
 */
export function component(type, attributes = {}, htmlattrs = {}) {
   /** @type {T} */
   const element = Object.assign(document.createElement(type), attributes)
   for (const attr of Object.keys(htmlattrs))
      element.setAttribute(attr, htmlattrs[attr])
   return element
}

/**
 * @param {ComponentDefinition} def
 */
export function register_component(def) {
   if (!!customElements.get(def.name)) {
      //throw new Error('custom element with that name already defined!')
      //console.log(`webcomponent of name ${def.name} already exists! skipping registration...`)
      return
   }
   if (!('style' in def)) def.style = ''
   if (!('attributes' in def)) def.attributes = new Array()
   if (!('events' in def)) def.events = new Array()
   if (!('accessors' in def)) def.accessors = new Array()
   customElements.define(
      def.name,
      /** @extends CustomElement */
      class extends CustomElement {
         static observedAttributes = [...def.attributes.map(attr => attr[0])]
         constructor() {
            super()
            this.attachShadow({ mode: 'open' })
            this.shadowRoot.innerHTML = def.html
            let stylesheet = new CSSStyleSheet()
            stylesheet.replaceSync(def.style)
            this.shadowRoot.adoptedStyleSheets = [stylesheet]
            //attributes
            this.attributeBehavior = new Map()
            for (let [id, behavior] of def.attributes) {
               behavior.converter ??= ((v) => v)
               this.attributeBehavior.set(id, behavior)
            }
            //this.attributeBehavior = def.attributes
            // event handlers
            /**
             * @type {Array<EventBehavior>}
             */
            this.eventBehavior = def.events.map(event => {
               return {
                  ...event,
                  registered: false
               }
            })

            this.accessor = {}
            def.accessors.forEach((accessor) => {
               this.accessor[accessor.name] = () => this.shadowRoot.querySelector(accessor.target)
            })
         }
         connectedCallback() {
            if ('on_connected' in def)
               def.on_connected(this)
            // register required event listeners and send them to provided callback
            for (let requested_event of this.eventBehavior) {
               if (requested_event.registered)
                  continue
               /** @type {Window|Element} */
               let target = window
               // special behavior for targeting window
               if (requested_event.target != 'window')
                  target = this.shadowRoot.querySelector(requested_event.target)
               if (target) {
                  target.addEventListener(requested_event.event, (event) => requested_event.callback(this, event))
                  requested_event.registered = true
               } else {
                  console.error(`cannot register event ${requested_event}, target could not be found`)
               }
            }
         }
         attributeChangedCallback(name, oldValue, newValue) {
            const behavior = this.attributeBehavior.get(name)
            const target = this.shadowRoot.querySelector(behavior.target)
            const settercmd = behavior.setter.includes(':') ? behavior.setter.split(':') : ['attribute', behavior.setter]
            switch (settercmd[0]) {
               case 'class': {
                  if (behavior.converter(newValue))
                     target.classList.add(settercmd[1])
                  else
                     target.classList.remove(settercmd[1])
               } break
               case 'style': {
                  target.style[settercmd[1]] = behavior.converter(newValue)
               } break
               case 'property': {
                  target[settercmd[1]] = behavior.converter(newValue)
               } break
               case 'attribute':
               default: {
                  target.setAttribute(settercmd[1], behavior.converter(newValue))
               }
            }
         }
         nest(component) {
            this.appendChild(component)
         }
      }
   )
}

/**
 * @extends HTMLElement
 */
export class CustomElement extends HTMLElement {
   /** @type {Array<string>} */
   static observedAttributes

   /** @type {Map<string, AttributeBehavior>} */
   attributeBehavior

   /** @type {Array<EventBehavior>} */
   eventBehavior

   /** @type {object} */
   accessor

   /** @type {object} */
   context_obj
}