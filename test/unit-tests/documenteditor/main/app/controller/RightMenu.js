/*!
 * SPDX-FileCopyrightText: 2026 Euro-Office contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The controller only needs the view module to exist; the view itself is stubbed below.
window.DE = window.DE || {};
DE.Controllers = DE.Controllers || {};
DE.Views = DE.Views || {};
define('documenteditor/main/app/view/RightMenu', [], function () {});

define([
    'documenteditor/main/app/controller/RightMenu'
], function () {
    describe('DE.Controllers.RightMenu while the mail merge recipients load', function () {
        var LOAD = 1, OTHER_ACTION = 2, LOAD_ERROR = -1, OTHER_ERROR = -2;
        var PARAGRAPH = 0, IMAGE = 2, MAIL_MERGE = 6;
        var controller, view, callbacks, pluginButton, previous;

        function button(type) {
            return {
                options: {type: type, value: type && 'plugin-1'},
                pressed: false,
                disabled: true,
                isDisabled: function () { return this.disabled; },
                setDisabled: function (value) { this.disabled = value; },
                toggle: function (state) { this.pressed = !!state; },
                trigger: function () { view.minimizedMode = !this.pressed; }
            };
        }

        function panel(id) {
            return {
                panelId: id,
                hidden: 1,
                locked: false,
                btn: button(),
                panel: {setLocked: function () {}, ChangeSettings: function () {}}
            };
        }

        function fire(name) {
            callbacks[name].apply(null, Array.prototype.slice.call(arguments, 1));
        }

        // Lets the editor's current turn end
        function nextTurn() {
            return new Promise(function (resolve) { setTimeout(resolve, 5); });
        }

        beforeEach(function () {
            previous = {asc: window.Asc, types: Common.Utils.documentSettingsType};
            window.Asc = {
                c_oAscAsyncAction: {MailMergeLoadFile: LOAD},
                c_oAscError: {ID: {MailMergeLoadFile: LOAD_ERROR}}
            };
            Common.Utils.documentSettingsType = {Paragraph: PARAGRAPH, Image: IMAGE, MailMerge: MAIL_MERGE};

            callbacks = {};
            pluginButton = button('plugin');
            pluginButton.disabled = false;
            view = {
                minimizedMode: false,
                active: 'id-paragraph-settings',
                loading: false,
                buttons: [button(), pluginButton],
                mergeSettings: {
                    setDocumentName: function () {},
                    setLoading: function (value) { view.loading = value; }
                },
                GetActivePane: function () { return this.minimizedMode ? null : this.active; },
                SetActivePane: function (type, open) {
                    if (this.minimizedMode && !open) return;
                    this.minimizedMode = false;
                    this.active = controller._settings[type].panelId;
                    pluginButton.pressed = false;
                },
                openPlugin: function (id) {
                    assert.equal(id, 'plugin-1');
                    pluginButton.pressed = true;
                    this.active = null;
                },
                setDisabledMoreMenuItem: function () {},
                setButtons: function () {},
                setMoreButton: function () {},
                updateScroller: function () {}
            };

            controller = Object.create(DE.Controllers.RightMenu.prototype);
            controller.rightmenu = view;
            controller._settings = [];
            controller._settings[PARAGRAPH] = panel('id-paragraph-settings');
            controller._settings[IMAGE] = panel('id-image-settings');
            controller._settings[MAIL_MERGE] = panel('id-mail-merge-settings');
            controller.onChangeProtectDocument = function () {};
            controller.getApplication = function () {
                return {getController: function () {
                    return {getView: function () { return {getDocumentCaption: function () { return ''; }}; }};
                }};
            };
            controller.api = {
                asc_registerCallback: function (name, handler) { callbacks[name] = handler; },
                getSelectedElements: function () { return []; }
            };
            controller.createDelayedElements();
        });

        afterEach(function () {
            window.Asc = previous.asc;
            Common.Utils.documentSettingsType = previous.types;
        });

        function assertLoading(expected, message) {
            assert.equal(controller.isMailMergeLoading(), expected, message);
            assert.equal(view.loading, expected, message + ': controls');
        }

        it('locks the panel from the start until the recipients are there', async function () {
            fire('asc_onStartAction', 1, OTHER_ACTION);
            assertLoading(false, 'another action');

            fire('asc_onStartAction', 1, LOAD);
            assertLoading(true, 'started');
            assert.equal(view.GetActivePane(), 'id-mail-merge-settings');

            // The converted list still has to be fetched after the action
            fire('asc_onEndAction', 1, LOAD);
            await nextTurn();
            assertLoading(true, 'converted');

            fire('asc_onStartMailMerge');
            assert.isFalse(controller.isMailMergeLoading());
            assert.equal(controller._settings[MAIL_MERGE].hidden, 0);
        });

        it('stays locked when an error has nothing to do with the list', async function () {
            fire('asc_onStartAction', 1, LOAD);
            fire('asc_onError', OTHER_ERROR);
            assertLoading(true, 'while converting');
            await nextTurn();
            fire('asc_onEndAction', 1, LOAD);
            assertLoading(true, 'converted after the error');

            fire('asc_onError', OTHER_ERROR);
            fire('asc_onEndAction', 1, OTHER_ACTION);
            assertLoading(true, 'while fetching');

            fire('asc_onError', LOAD_ERROR);
            assertLoading(false, 'the list itself failed');
        });

        it('goes back when the server refuses the list with an error of its own', function () {
            fire('asc_onStartAction', 1, LOAD);
            fire('asc_onError', OTHER_ERROR);
            fire('asc_onEndAction', 1, LOAD);

            assertLoading(false, 'refused');
            assert.equal(view.GetActivePane(), 'id-paragraph-settings');
            assert.equal(controller._settings[MAIL_MERGE].hidden, 1);
            assert.isTrue(controller._settings[MAIL_MERGE].btn.disabled);
        });

        it('keeps an earlier list after a failure', function () {
            controller._settings[MAIL_MERGE].hidden = 0;
            fire('asc_onStartAction', 1, LOAD);
            fire('asc_onError', LOAD_ERROR);

            assertLoading(false, 'failed');
            assert.equal(controller._settings[MAIL_MERGE].hidden, 0);
            assert.isFalse(controller._settings[MAIL_MERGE].btn.disabled);
        });

        it('goes back to an open plugin', function () {
            pluginButton.pressed = true;
            view.active = null;
            fire('asc_onStartAction', 1, LOAD);
            assert.equal(view.GetActivePane(), 'id-mail-merge-settings');
            assert.isFalse(pluginButton.pressed);

            fire('asc_onError', LOAD_ERROR);
            assert.isTrue(pluginButton.pressed);
            assert.isNull(view.GetActivePane());
        });

        it('leaves a panel that was chosen while loading alone', function () {
            pluginButton.pressed = true;
            view.active = null;
            fire('asc_onStartAction', 1, LOAD);
            view.SetActivePane(IMAGE);

            fire('asc_onError', LOAD_ERROR);
            assert.equal(view.GetActivePane(), 'id-image-settings');
        });
    });
});
