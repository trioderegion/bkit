import ExtractorBase from './base.mjs';

//class KeepIdActor extends CONFIG.Actor.documentClass {
//  static async create(data = {}, operation = {}) {
//    operation.keepId = true;
//    return super.create(data, operation);
//  }
//
//  static get implementation() {return this};
//}

export default class SimpleActorExtractor extends ExtractorBase {
  static {
    Hooks.on('%id%.extractorEntries', entries => {
      entries.push({
        title: 'Extract Actors by Header',
        action: 'extract-simple-actor',
        cmd: () => new this().extract()
      });
    })
  }

  get documentName() {
    return 'Actor';
  }

  async _setup() {
    const options = foundry.utils.mergeObject({
      level: 1,
      type: 'npc',
    }, game.user.getFlag('%id%', `${this.documentName}-extractor`) ?? {});

    const fields = [
      new foundry.data.fields.NumberField({label: 'Actor Header Level'}).toFormGroup({}, {name: 'level', value: options.level, choices: {1: 1, 2: 2, 3: 3, 4: 4, 5: 5}}).outerHTML,
      new foundry.data.fields.StringField({label: 'Actor Type'}).toFormGroup({}, {name: 'type', value: options.type}).outerHTML,
    ]

    const content = `<fieldset>${fields.join('')}</fieldset>`;

    const answer = await foundry.applications.api.DialogV2.prompt({
      content,
      title: 'Create Actors from Headers',
      ok: {
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
      },
      position: {top: 100},
      rejectClose: true
    })

    foundry.utils.mergeObject(options, answer);
    return options;
  }

  async extract() {
    const options = await this._setup();

    const {range: fullRange = null} = this.getSelection();
    const fragment = fullRange.cloneContents();

    const wrapper = document.createElement("div");
    wrapper.appendChild(fragment);

    for (const header of wrapper.querySelectorAll(`h${options.level}`)) {
      options.name = header.innerText;

      const context = await this.promptContext(this.documentName, {name, ...options});

      if (!context) return;
      
      const entry = {
        _id: this.genID(context.name, context.prefix),
        folder: context.folder,
        name: context.name,
        type: context.type,
      }

      foundry.utils.mergeObject(context, await this.validateTarget({id: entry._id, type: entry.type, target: context.target}));

      await CONFIG.Actor.documentClass.create(entry, context);

    }
  }

}
