import ExtractorBase from './base.mjs';

class KeepIdJournal extends CONFIG.JournalEntry.documentClass {
  static async create(data = {}, operation = {}) {
    operation.keepId = true;
    return super.create(data, operation);
  }

  static get implementation() {return this};
}

export default class PageSplitter extends ExtractorBase {

  static {
    Hooks.on('getJournalEntryPageContextOptions', (journal, options) => {
      options.push({
        name: 'Split on Headers',
        icon: '<i class="fa-solid fa-code-branch"></i>',
        callback: header => {
          const li = header.closest(".page");
          const us = journal.document.pages.get(li.dataset.pageId);
          (new this().split({pageuuid: us.uuid, targetuuid: us.parent.uuid}));
        }
      });
    });
  }

  get documentName() {
    return 'JournalEntryPage';
  }

  async split({pageuuid = null, targetuuid = null}, options = {}) {

    options.asNew ??= false;
    options.level ??= 3;
    options.type ??= 'text';
    options.removeSource ??= false;
    options.preamble ??= true;
    options.prefix ??= '';

    foundry.utils.mergeObject(options, game.user.getFlag('%id%', `${this.documentName}-extractor`) ?? {});

    const fields = [
      new foundry.data.fields.StringField({label: 'Page to Split'}).toFormGroup({}, {name: 'pageuuid', value: pageuuid}).outerHTML,
      '<hr>',
      new foundry.data.fields.DocumentUUIDField({label: 'Target Journal', required: false}).toFormGroup({}, {name: 'targetuuid', value: targetuuid}).outerHTML,
      '<p>or</p>',
      new foundry.data.fields.BooleanField({label: 'Create in New Journal'}).toFormGroup({}, {name: 'asNew', value: options.asNew}).outerHTML,
      '<hr>',
      new foundry.data.fields.NumberField({label: 'Split at Header'}).toFormGroup({}, {name: 'level', value: options.level, choices: {1: 1, 2: 2, 3: 3, 4: 4, 5: 5}}).outerHTML,
      new foundry.data.fields.StringField({label: 'Create as Type'}).toFormGroup({}, {name: 'type', value: options.type}).outerHTML,
      new foundry.data.fields.BooleanField({label: 'Remove from Source'}).toFormGroup({}, {name: 'removeSource', value: options.removeSource}).outerHTML,
      new foundry.data.fields.BooleanField({label: 'Include Preamble'}).toFormGroup({}, {name: 'preamble', value: options.preamble}).outerHTML,
      new foundry.data.fields.StringField({label: 'ID Prefix'}).toFormGroup({}, {name: 'prefix', value: options.prefix}).outerHTML,
    ];

    const content = `<fieldset>${fields.join('')}</fieldset>`;

    const answer = await foundry.applications.api.DialogV2.prompt({
      content,
      title: 'Split Page by Headers',
      ok: {
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
      },
      position: {top: 100},
      rejectClose: true
    })

    pageuuid = answer.pageuuid;
    targetuuid = answer.targetuuid;
    const level = answer.level;
    const type = answer.type;
    const removeSource = answer.removeSource;
    const asNew = answer.asNew;

    await game.user.setFlag('%id%', `${this.documentName}-extractor`, answer);

    const page = await fromUuid(pageuuid);

    if (asNew) {
      const entryInfo = await this.promptContext('JournalEntry', {name: page.name, prefix: answer.prefix});
      if (!entryInfo) return;
      
      const entryData = {
        _id: this.genID(entryInfo.name, entryInfo.prefix),
        folder: entryInfo.folder,
        name: entryInfo.name,
      }

      const context = await this.validateTarget({id: entryData._id, type: 'JournalEntry', target: entryInfo.target});

      const target = await KeepIdJournal.createDialog(entryData, context);
      targetuuid = target.uuid;

      target.sheet.render({force: true});
    }

    const journal = await fromUuid(targetuuid);

    const targetHeaders = Array.from({length: level}, (v, i) => `h${i + 1}`);
    const elementToSplitOn = `:is(${targetHeaders.join(',')})`

    function nextUntil(elem, selector, filter) {

      // Setup siblings array
      const siblings = [];

      // Get the next sibling element
      elem = elem.nextElementSibling;

      // As long as a sibling exists
      while (elem) {

        // If we've reached our match, bail
        if (elem.matches(selector)) break;

        // If filtering by a selector, check if the sibling matches
        if (filter && !elem.matches(filter)) {
          elem = elem.nextElementSibling;
          continue;
        }

        // Otherwise, push it to the siblings array
        siblings.push(elem);

        // Get the next sibling element
        elem = elem.nextElementSibling;

      }

      return siblings;

    };

    const div = document.createElement("div");
    div.innerHTML = page.text.content;

    /* Insert faux header representing the page title/header */
    const fauxLevel = page.title.level;
    const fauxHeader = `<h${fauxLevel}>${page.name}</h${fauxLevel}>`;
    div.insertAdjacentHTML('afterbegin', fauxHeader);

    const headings = div.querySelectorAll(elementToSplitOn);

    const pageData = Array.from(headings).map( (heading, index) => {

      const _id = (index == 0 && !answer.preamble) ? page.id : this.genID(answer.prefix + (heading.innerText ?? 'split'));
      if (index != 0 || answer.preamble) this.validateTarget({id: _id, type: this.documentName, target: targetuuid}); 

      const siblings = nextUntil(heading, elementToSplitOn);
      const pageHTML = siblings.map( sib => sib.outerHTML ).join('');

      if (index == 0 && !answer.preamble) return {
        text: {content: pageHTML},
      }

      return {
        _id,
        type,
        name: (heading.innerText ?? '[Split Page]'),
        sort: (page.sort + 100 * index),
        'text.content': pageHTML,
        'title.level': (heading.tagName?.at(1) ?? 1),
      }

    });

    if (answer.preamble) {
      //const [update, ...creation] = pageData;
      await journal.createEmbeddedDocuments("JournalEntryPage", pageData, {keepId: true});
      if (removeSource) await page.delete();
    } else {
      const [update, ...creation] = pageData;
      await journal.createEmbeddedDocuments("JournalEntryPage", creation, {keepId: true});
      if (removeSource) await page.update(update);
    }

  }
}

