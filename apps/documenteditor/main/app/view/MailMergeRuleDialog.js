/*
 * SPDX-FileCopyrightText: Euro-Office contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * Adds or changes a mail merge rule that compares a merge field: an IF, NEXTIF or SKIPIF field.
 * Options: api, type (IF, NEXTIF or SKIPIF), rule (the rule at the cursor to change, as asc_GetMailMergeRule returns
 * it) and handler, which is called when the dialog closes.
 */
define([], function () { 'use strict';

    // Not operators of their own: = and <> with an empty value
    var BLANK = 'blank',
        NOT_BLANK = 'not-blank';

    DE.Views.MailMergeRuleDialog = Common.UI.Window.extend(_.extend({
        options: {
            width: 500,
            header: true,
            style: 'min-width: 500px;',
            cls: 'modal-dlg',
            buttons: ['ok', 'cancel']
        },

        initialize : function(options) {
            options = options || {};
            this.rule = options.rule;
            this.type = this.rule ? this.rule.type : options.type;
            this.api = options.api;
            this.fields = this.api.asc_GetMailMergeFieldsNameList() || [];

            _.extend(this.options, {
                title: this.type === 'IF' ? this.textTitleIf : this.type === 'NEXTIF' ? this.textTitleNextIf : this.textTitleSkipIf
            }, options);

            this.template = [
                '<div class="box">',
                    '<label class="input-label"><%- scope.type === "NEXTIF" ? scope.textIfNext : scope.type === "SKIPIF" ? scope.textIfSkip : scope.textIf %></label>',
                    '<div style="display: flex; gap: 8px; margin: 4px 0 12px;">',
                        '<div id="mmerge-rule-field" class="input-group-nr" style="flex: 1 1 0; min-width: 0;"></div>',
                        '<div id="mmerge-rule-operator" class="input-group-nr" style="flex: 0 0 200px;"></div>',
                        '<div id="mmerge-rule-value" style="flex: 1 1 0; min-width: 0;"></div>',
                    '</div>',
                    '<% if (scope.type === "IF") { %>',
                        '<label class="input-label"><%- scope.textThen %></label>',
                        '<div id="mmerge-rule-true" class="input-row" style="margin: 4px 0 12px;"></div>',
                        '<label class="input-label"><%- scope.textElse %></label>',
                        '<div id="mmerge-rule-false" class="input-row" style="margin: 4px 0 8px;"></div>',
                    '<% } %>',
                    '<label class="light"><%- scope.type === "IF" ? scope.textHintIf : scope.textHint %></label>',
                '</div>'
            ].join('');

            this.options.tpl = _.template(this.template)({scope: this});

            Common.UI.Window.prototype.initialize.call(this, this.options);
        },

        render: function() {
            Common.UI.Window.prototype.render.call(this);

            var me = this,
                names = this.fields.slice();
            // The field of a rule can be missing in the recipient list that is loaded
            if (this.rule && names.indexOf(this.rule.field) < 0)
                names.unshift(this.rule.field);

            this.cmbField = new Common.UI.ComboBox({
                el: this.$window.find('#mmerge-rule-field'),
                cls: 'input-group-nr',
                menuStyle: 'min-width: 100%; max-height: 200px;',
                editable: false,
                takeFocusOnClose: true,
                scrollAlwaysVisible: true,
                ariaLabel: this.textField,
                data: names.map(function(name) {
                    return {value: name, displayValue: name};
                })
            });

            this.cmbOperator = new Common.UI.ComboBox({
                el: this.$window.find('#mmerge-rule-operator'),
                cls: 'input-group-nr',
                menuStyle: 'min-width: 100%;',
                editable: false,
                takeFocusOnClose: true,
                ariaLabel: this.textComparison,
                data: [
                    {value: '=', displayValue: this.textEqual},
                    {value: '<>', displayValue: this.textNotEqual},
                    {value: '<', displayValue: this.textLess},
                    {value: '>', displayValue: this.textGreater},
                    {value: '<=', displayValue: this.textLessEqual},
                    {value: '>=', displayValue: this.textGreaterEqual},
                    {value: BLANK, displayValue: this.textBlank},
                    {value: NOT_BLANK, displayValue: this.textNotBlank}
                ]
            });
            this.cmbOperator.on('selected', _.bind(this.updateValue, this));

            this.inputValue = this.createInput('#mmerge-rule-value', this.textValue);
            if (this.type === 'IF') {
                this.inputTrue = this.createInput('#mmerge-rule-true', this.textThen);
                this.inputFalse = this.createInput('#mmerge-rule-false', this.textElse);
            }

            this.setRule(this.rule || {type: this.type, field: names[0], operator: '=', value: ''});
            // A new rule starts with a value to fill in, not with "is blank"
            if (!this.rule)
                this.cmbOperator.setValue('=');
            this.updateValue();

            this.$window.find('.dlg-btn').on('click', function(event) {
                me._handleInput(event.currentTarget.attributes['result'].value);
            });
        },

        createInput: function(selector, label) {
            var me = this;
            var input = new Common.UI.InputField({
                el: this.$window.find(selector),
                allowBlank: true,
                validateOnBlur: false,
                style: 'width: 100%;',
                ariaLabel: label,
                validation: function() {
                    return me.checkText(me.getText(input));
                }
            });
            return input;
        },

        setText: function(input, text) {
            input.originalText = text || '';
            input.setValue(input.originalText);
        },

        // The browser drops the line breaks of a text in an input, so a text that nobody changed is given back as it was
        getText: function(input) {
            var value = input.getValue(),
                original = input.originalText;
            return value === original.replace(/[\r\n]/g, '') ? original : value;
        },

        // A text stands in quotation marks in the field code, so it cannot hold any, nor end with a backslash. The names
        // of merge fields can stand in it as «Name»: those of the recipient list and those that the rule already holds.
        checkText: function(value) {
            var rule = this.rule || {},
                pattern = /«([^«»]*)»/g,
                known = this.fields.concat([rule.field]);
            [rule.value, rule.trueText, rule.falseText].forEach(function(text) {
                (text || '').replace(pattern, function(match, name) { known.push(name); });
            });

            var unknown,
                text = value.replace(pattern, function(match, name) {
                    if (known.indexOf(name) < 0)
                        unknown = name;
                    return '';
                });
            if (unknown !== undefined)
                return this.txtUnknownField.replace('%1', function() { return unknown; });
            return /["“”„«»]/.test(text) || /\\$/.test(value) ? this.txtNotAllowed : true;
        },

        getInputs: function() {
            return [this.inputValue].concat(this.type === 'IF' ? [this.inputTrue, this.inputFalse] : []);
        },

        updateValue: function() {
            var operator = this.cmbOperator.getValue();
            this.inputValue.setDisabled(operator === BLANK || operator === NOT_BLANK);
        },

        setRule: function(rule) {
            var isBlank = !rule.value && (rule.operator === '=' || rule.operator === '<>');
            this.cmbField.setValue(rule.field);
            this.cmbOperator.setValue(isBlank ? (rule.operator === '=' ? BLANK : NOT_BLANK) : rule.operator);
            this.setText(this.inputValue, rule.value);
            if (this.type === 'IF') {
                this.setText(this.inputTrue, rule.trueText);
                this.setText(this.inputFalse, rule.falseText);
            }
        },

        getRule: function() {
            var operator = this.cmbOperator.getValue(),
                isBlank = operator === BLANK || operator === NOT_BLANK,
                rule = {
                    type: this.type,
                    field: this.cmbField.getValue(),
                    operator: isBlank ? (operator === BLANK ? '=' : '<>') : operator,
                    value: isBlank ? '' : this.getText(this.inputValue)
                };
            if (this.type === 'IF') {
                rule.trueText = this.getText(this.inputTrue);
                rule.falseText = this.getText(this.inputFalse);
            }
            return rule;
        },

        saveRule: function() {
            var rule = this.getRule();
            if (!this.rule)
                return this.api.asc_AddMailMergeRule(rule);

            // Another user can have changed the rule, or removed it so that the cursor is in another one. The id tells
            // apart two rules with the same values.
            return _.isEqual(this.rule, this.api.asc_GetMailMergeRule()) && this.api.asc_EditMailMergeRule(rule);
        },

        getFocusedComponents: function() {
            return [this.cmbField, this.cmbOperator].concat(this.getInputs(), this.getFooterButtons());
        },

        getDefaultFocusableComponent: function () {
            return this.inputValue.isDisabled() ? this.cmbField : this.inputValue;
        },

        _handleInput: function(state) {
            if (state === 'ok') {
                var invalid = _.find(this.getInputs(), function(input) {
                    return !input.isDisabled() && input.checkValidate() !== true;
                });
                if (invalid) {
                    invalid.focus();
                    return;
                }

                if (!this.saveRule()) {
                    // The dialog stays open, so that nothing the user wrote is lost
                    Common.UI.warning({
                        maxwidth: 500,
                        msg: this.txtNotSaved,
                        callback: _.bind(function() {
                            this.getDefaultFocusableComponent().focus();
                        }, this)
                    });
                    return;
                }
            }

            this.options.handler && this.options.handler.call(this);
            this.close();
        },

        onPrimary: function() {
            this._handleInput('ok');
            return false;
        },

        textTitleIf: 'If...Then...Else',
        textTitleNextIf: 'Next record if',
        textTitleSkipIf: 'Skip record if',
        textIf: 'If',
        textIfNext: 'Go to the next record if',
        textIfSkip: 'Leave out the letter if',
        textField: 'Merge field',
        textComparison: 'Comparison',
        textValue: 'Compare to',
        textThen: 'Insert this text',
        textElse: 'Otherwise insert this text',
        textEqual: 'is equal to',
        textNotEqual: 'is not equal to',
        textLess: 'is less than',
        textGreater: 'is greater than',
        textLessEqual: 'is less than or equal to',
        textGreaterEqual: 'is greater than or equal to',
        textBlank: 'is blank',
        textNotBlank: 'is not blank',
        textHint: 'Upper and lower case are different. With "is equal to" and "is not equal to", ? stands for one character and * for any text.',
        textHintIf: 'Upper and lower case are different. With "is equal to" and "is not equal to", ? stands for one character and * for any text. To insert a merge field in a text, write its name as «Name».',
        txtUnknownField: 'There is no merge field named %1.',
        txtNotAllowed: 'The text cannot contain double quotation marks or end with a backslash.',
        txtNotSaved: 'The rule could not be saved. The text may be locked, another user may be editing it or have changed the rule, or the name of the merge field cannot be used in a field code, for example because it starts with a backslash.'

    }, DE.Views.MailMergeRuleDialog || {}))
});
