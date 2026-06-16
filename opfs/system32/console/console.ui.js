import { FoxComponent, FoxUI } from 'http://localhost:8080/opfs/system32/foxinit-desktop/foxui.js'

export default class ConsoleUi extends FoxUI {
   static innerHtml = `<content>
   <span></span>
   <ul role="list"><slot></slot></ul>
   <div>
      <span></span>
      <input type="text" id="console-input" autocapitalize="off"/>
   </div>
</content>`
   static css = `
content {
   display: flex;
   height: 100%;
   width: 100%;
   flex-direction: column;
   background-color: rgba(0,0,0,0.75);
   overflow-y: auto;
}
ul {
   list-style: none;
   margin: 0;
   padding: 0;
   width: 100%;
   flex-basis: content;
}
div {
   width: 100%;
   height: 20px;
   line-height: 20px;
   /*border-top: 2px solid grey;*/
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
   /*padding-right: 0.5rem;*/
}
`

   constructor(args) {
      super(args)

      if (!customElements.get('foxos-proc-console-result'))
         customElements.define('foxos-proc-console-result', ConsoleResult)

      const input = this.shadowRoot.querySelector('input')
      input.addEventListener('keydown', this.onKeydown)
   }

   /** @param {KeyboardEvent} event */
   onKeydown = (event) => {
      switch (event.key) {
         case 'Enter': {
            /** @type {HTMLInputElement} */
            //@ts-ignore necessary because strict typing ououeg
            const element = event.target
            this.textInput = element.value
            this.dispatchEvent(new CustomEvent('inputentered', {
               detail: this.textInput,
               bubbles: true
            }))
            element.value = ''
            this.uievent('input', { buffer: this.textInput })
            event.stopPropagation()
         }
         default: { }
      }
   }

   connectedCallback() {
      this.tasks.focus()
   }

   onuitask = (task) => {
      if (task.uitask in this.tasks)
         this.tasks[task.uitask](task.data)
   }

   tasks = {
      writeline: ({ buffer }) => {
         this.appendChild(new ConsoleResult(buffer))
         this.tasks.scrolltobottom()
      },
      setprompt: ({ buffer }) => {
         const prompt = this.shadowRoot.querySelector('div span')
         prompt.textContent = buffer
      },
      scrolltobottom: () => {
         this.shadowRoot.firstElementChild.scrollTo(0, this.shadowRoot.firstElementChild.scrollHeight)
      },

      focus: () => {
         const input = this.shadowRoot.querySelector('input')
         input.focus()
      }
   }
}

export class ConsoleResult extends FoxComponent {
   static innerHtml = (_values) => `
<li><pre><slot></slot></pre></li>
`
   static css = `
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
`

   /** @param {string} textContent */
   constructor(textContent) {
      super({})
      this.textContent = textContent
   }
}
