// deck.gl
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors

import React, {Component, Fragment, createRef} from 'react';
import {createRoot} from 'react-dom/client';
import AutoSizer from 'react-virtualized-auto-sizer';
import {Map} from 'react-map-gl/maplibre';
import DeckWithMapLibre from './deck-with-maplibre';
import DeckWithGoogleMaps from './deck-with-google-maps';

import {FlyToInterpolator} from '@deck.gl/core';
import {JSONConverter, JSONConfiguration, _shallowEqualObjects} from '@deck.gl/json';
import JSON_CONVERTER_CONFIGURATION from './configuration';

import Editor, {OnMount} from '@monaco-editor/react';
import * as monaco from 'monaco-editor';

import JSON_TEMPLATES from '../json-examples';

const INITIAL_TEMPLATE = Object.keys(JSON_TEMPLATES)[0];

function stringifyJson(json: unknown): string {
  return typeof json !== 'string' ? JSON.stringify(json, null, 2) : json;
}

// Set your mapbox token here
const GOOGLE_MAPS_TOKEN = process.env.GoogleMapsAPIKey; // eslint-disable-line

function isFunctionObject(value) {
  return typeof value === 'object' && '@@function' in value;
}

function addUpdateTriggersForAccessors(json) {
  if (!json || !json.layers) return;

  for (const layer of json.layers) {
    const updateTriggers = {};
    for (const [key, value] of Object.entries(layer)) {
      if ((key.startsWith('get') && typeof value === 'string') || isFunctionObject(value)) {
        updateTriggers[key] = value;
      }
    }
    if (Object.keys(updateTriggers).length) {
      layer.updateTriggers = updateTriggers;
    }
  }
}

interface AppState {
  currentTemplate: string;
  originalText: string;
  text: string;
  hasUnsavedChanges: boolean;
  jsonProps: Record<string, unknown>;
  initialViewState: Record<string, any> | null;
  showConfirmDialog: boolean;
  pendingTemplate: string | null;
  canUndo: boolean;
  canRedo: boolean;
}

export default class App extends Component {
  jsonConverter: JSONConverter;
  editor: monaco.editor.IStandaloneCodeEditor | null = null;
  selectRef = createRef<HTMLSelectElement>();

  state: AppState = {
    currentTemplate: INITIAL_TEMPLATE,
    originalText: '',
    text: '',
    hasUnsavedChanges: false,
    jsonProps: {} as Record<string, unknown>,
    initialViewState: null as Record<string, any> | null,
    showConfirmDialog: false,
    pendingTemplate: null,
    canUndo: false,
    canRedo: false
  };

  constructor(props) {
    super(props);
    const configuration = new JSONConfiguration(JSON_CONVERTER_CONFIGURATION);
    this.jsonConverter = new JSONConverter({configuration});
  }

  componentDidMount() {
    this._setTemplate(INITIAL_TEMPLATE, false);
  }

  _updateUndoRedoState() {
    if (this.editor) {
      const model = this.editor.getModel();
      if (model) {
        this.setState({
          canUndo: model.canUndo(),
          canRedo: model.canRedo()
        });
      }
    }
  }

  _checkUnsavedChanges(currentText: string): boolean {
    return currentText !== this.state.originalText;
  }

  _setTemplate(templateName: string, checkUnsaved: boolean = true) {
    const json = JSON_TEMPLATES[templateName];
    if (!json) return;

    const text = stringifyJson(json);

    if (checkUnsaved && this.state.hasUnsavedChanges) {
      this.setState({
        showConfirmDialog: true,
        pendingTemplate: templateName
      });
      return;
    }

    this._applyTemplate(templateName, text, json);
  }

  _applyTemplate(templateName: string, text: string, json: any) {
    this._setEditorText(text);
    this._setJSON(json);
    this.setState({
      currentTemplate: templateName,
      originalText: text,
      hasUnsavedChanges: false,
      showConfirmDialog: false,
      pendingTemplate: null
    });

    if (this.selectRef.current) {
      this.selectRef.current.value = templateName;
    }
  }

  _confirmSwitchTemplate(applyChanges: boolean) {
    const {pendingTemplate} = this.state;
    if (!pendingTemplate) {
      this.setState({showConfirmDialog: false, pendingTemplate: null});
      return;
    }

    if (applyChanges) {
      const json = JSON_TEMPLATES[pendingTemplate];
      const text = stringifyJson(json);
      this._applyTemplate(pendingTemplate, text, json);
    } else {
      this.setState({showConfirmDialog: false, pendingTemplate: null});
    }
  }

  _setJSON(json) {
    addUpdateTriggersForAccessors(json);
    const jsonProps = this.jsonConverter.convert(json);
    this._updateViewState(jsonProps);
    this.setState({jsonProps});
  }

  _updateViewState(json) {
    const initialViewState = json.initialViewState || json.viewState;
    if (initialViewState) {
      const updateViewState =
        !this.state.initialViewState ||
        !_shallowEqualObjects(initialViewState, this.state.initialViewState);

      if (updateViewState) {
        this.setState({
          initialViewState: {
            ...initialViewState,
            transitionDuration: 4000,
            transitionInterpolator: new FlyToInterpolator()
          }
        });
      }
    }
    return json;
  }

  _setEditorText(json: unknown) {
    const text = stringifyJson(json);
    this.setState({text});
  }

  _onEditorMount: OnMount = (editor, monacoInstance) => {
    this.editor = editor;

    editor.onDidChangeModelContent(() => {
      this._updateUndoRedoState();
    });

    editor.onDidChangeModel(() => {
      this._updateUndoRedoState();
    });

    editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyZ, () => {
      this._handleUndo();
    });

    editor.addCommand(
      monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyMod.Shift | monacoInstance.KeyCode.KeyZ,
      () => {
        this._handleRedo();
      }
    );

    editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyY, () => {
      this._handleRedo();
    });
  };

  _handleUndo() {
    if (this.editor) {
      this.editor.trigger('keyboard', 'undo', null);
      this._updateUndoRedoState();
    }
  }

  _handleRedo() {
    if (this.editor) {
      this.editor.trigger('keyboard', 'redo', null);
      this._updateUndoRedoState();
    }
  }

  _onTemplateChange(event) {
    const value = event && event.target && event.target.value;
    if (value) {
      this._setTemplate(value, true);
    }
  }

  _onEditorChange(value: string | undefined) {
    if (value === undefined) return;

    const text = value;
    const hasUnsavedChanges = this._checkUnsavedChanges(text);

    let json = null;
    try {
      json = text && JSON.parse(text);
    } catch (error) {
      // ignore error, user is editing and not yet correct JSON
    }
    this._setEditorText(text);
    this._setJSON(json);
    this.setState({hasUnsavedChanges});
  }

  _renderJsonSelector() {
    const {hasUnsavedChanges, currentTemplate} = this.state;
    return (
      <div className="toolbar">
        <div className="template-selector-wrapper">
          <select
            ref={this.selectRef}
            name="JSON templates"
            value={currentTemplate}
            onChange={event => this._onTemplateChange(event)}
          >
            {Object.entries(JSON_TEMPLATES).map(([key]) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
          {hasUnsavedChanges && <span className="unsaved-indicator">*</span>}
        </div>
        <div className="editor-controls">
          <button
            className="control-btn"
            onClick={() => this._handleUndo()}
            disabled={!this.state.canUndo}
            title="Undo (Ctrl+Z)"
          >
            ↩
          </button>
          <button
            className="control-btn"
            onClick={() => this._handleRedo()}
            disabled={!this.state.canRedo}
            title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
          >
            ↪
          </button>
        </div>
      </div>
    );
  }

  _renderConfirmDialog() {
    if (!this.state.showConfirmDialog) return null;

    return (
      <div className="modal-overlay">
        <div className="modal-dialog">
          <h3>Unsaved Changes</h3>
          <p>You have unsaved changes. Are you sure you want to switch to another example?</p>
          <p>Your current changes will be lost.</p>
          <div className="modal-actions">
            <button
              className="modal-btn modal-btn-cancel"
              onClick={() => this._confirmSwitchTemplate(false)}
            >
              Cancel
            </button>
            <button
              className="modal-btn modal-btn-confirm"
              onClick={() => this._confirmSwitchTemplate(true)}
            >
              Switch Anyway
            </button>
          </div>
        </div>
      </div>
    );
  }

  render() {
    const {jsonProps, initialViewState, hasUnsavedChanges} = this.state;

    let deckMap;
    if (jsonProps.google === true) {
      deckMap = (
        <DeckWithGoogleMaps
          initialViewState={initialViewState}
          id="json-deck"
          {...jsonProps}
          googleMapsToken={GOOGLE_MAPS_TOKEN}
        />
      );
    } else {
      deckMap = (
        <DeckWithMapLibre
          id="json-deck"
          {...jsonProps}
          initialViewState={initialViewState}
          Map={Map}
        />
      );
    }

    return (
      <Fragment>
        <div id={`unsaved-${hasUnsavedChanges ? 'visible' : 'hidden'}`} style={{display: 'none'}} />
        {this._renderConfirmDialog()}
        {/* Left Pane: Monaco Editor and Template Selector */}
        <div id="left-pane">
          {this._renderJsonSelector()}

          <div id="editor">
            <AutoSizer>
              {({width, height}) => (
                <Editor
                  width={`${width}px`}
                  height={`${height}px`}
                  defaultLanguage="json"
                  theme="light"
                  value={this.state.text}
                  onChange={value => this._onEditorChange(value)}
                  onMount={this._onEditorMount}
                  options={{scrollBeyondLastLine: false}}
                />
              )}
            </AutoSizer>
          </div>
        </div>

        {/* Right Pane: DeckGL */}
        <div id="right-pane">{deckMap}</div>
      </Fragment>
    );
  }
}

export function renderToDOM(container) {
  createRoot(container).render(<App />);
}
