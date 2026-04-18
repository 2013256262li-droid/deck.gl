import React, {PureComponent} from 'react';
import {DeckGL} from '@deck.gl/react';
import {ScatterplotLayer} from '@deck.gl/layers';

const SAMPLE_DATA = [
  {position: [-122.4, 37.7], name: 'Point A', value: 100},
  {position: [-122.41, 37.75], name: 'Point B', value: 200},
  {position: [-122.39, 37.78], name: 'Point C', value: 150},
  {position: [-122.42, 37.72], name: 'Point D', value: 175},
  {position: [-122.38, 37.76], name: 'Point E', value: 250},
];

const INITIAL_VIEW_STATE = {
  longitude: -122.4,
  latitude: 37.75,
  zoom: 11,
  pitch: 0,
  bearing: 0
};

function isAccessor(propName) {
  return propName.startsWith('get');
}

function computeRenderedProperties(layerProps, selectedObject) {
  const renderedProps = {};
  for (const key in layerProps) {
    if (isAccessor(key)) {
      const accessor = layerProps[key];
      try {
        if (typeof accessor === 'function') {
          renderedProps[key] = accessor(selectedObject);
        } else {
          renderedProps[key] = accessor;
        }
      } catch (e) {
        renderedProps[key] = 'Error computing';
      }
    } else if (
      ['opacity', 'pickable', 'autoHighlight', 'highlightColor', 'visible', 'radiusScale', 'radiusMinPixels', 'radiusMaxPixels'].includes(key)
    ) {
      renderedProps[key] = layerProps[key];
    }
  }
  return renderedProps;
}

function formatPropertyValue(value) {
  if (Array.isArray(value)) {
    if (value.length === 4 && value.every(v => typeof v === 'number')) {
      return `RGBA(${value[0]}, ${value[1]}, ${value[2]}, ${value[3]})`;
    }
    if (value.length === 3 && value.every(v => typeof v === 'number')) {
      return `RGB(${value[0]}, ${value[1]}, ${value[2]})`;
    }
    return `[${value.join(', ')}]`;
  }
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value.toString() : value.toFixed(2);
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  return String(value);
}

export default class App extends PureComponent {
  constructor(props) {
    super(props);
    this.state = {
      selected: null,
      selectedLayerId: null,
      selectedObjectIndex: null,
      compareMode: false,
      savedState: null,
      layerSettings: {
        radiusScale: 1,
        opacity: 0.8,
        pickable: true,
        autoHighlight: true
      }
    };
  }

  _onSelectObject(info) {
    if (info && info.object && info.layer) {
      this.setState({
        selected: info,
        selectedLayerId: info.layer.id,
        selectedObjectIndex: info.index
      });
    } else {
      this.setState({
        selected: null,
        selectedLayerId: null,
        selectedObjectIndex: null
      });
    }
  }

  _onAutoSelectPoint(index) {
    const object = SAMPLE_DATA[index];
    const mockInfo = {
      object: object,
      index: index,
      coordinate: object.position,
      layer: { id: 'scatterplot-layer' }
    };
    this._onSelectObject(mockInfo);
  }

  _onClearSelection() {
    this.setState({
      selected: null,
      selectedLayerId: null,
      selectedObjectIndex: null,
      compareMode: false,
      savedState: null
    });
  }

  _onToggleCompareMode() {
    const {compareMode, selected, layerSettings, selectedObjectIndex} = this.state;
    if (!compareMode && selected) {
      const layerProps = this._getLayerProps(layerSettings);
      this.setState({
        compareMode: true,
        savedState: {
          settings: JSON.parse(JSON.stringify(layerSettings)),
          selectedObjectIndex: selectedObjectIndex,
          renderedProps: computeRenderedProperties(layerProps, selected.object)
        }
      });
    } else {
      this.setState({
        compareMode: false,
        savedState: null
      });
    }
  }

  _onRestoreSavedState() {
    const {savedState} = this.state;
    if (savedState) {
      this.setState({
        layerSettings: JSON.parse(JSON.stringify(savedState.settings))
      });
    }
  }

  _onUpdateLayerSetting(key, value) {
    this.setState(prevState => ({
      layerSettings: {
        ...prevState.layerSettings,
        [key]: value
      }
    }));
  }

  _getLayerProps(settings) {
    return {
      data: SAMPLE_DATA,
      getPosition: d => d.position,
      getFillColor: d => d.value > 180 ? [255, 0, 0] : [0, 128, 255],
      getRadius: d => d.value * 0.5,
      radiusScale: settings.radiusScale,
      radiusMinPixels: 5,
      radiusMaxPixels: 100,
      opacity: settings.opacity,
      pickable: settings.pickable,
      autoHighlight: settings.autoHighlight,
      highlightColor: [0, 255, 255, 200]
    };
  }

  _renderLayers() {
    const {selectedLayerId, selectedObjectIndex, layerSettings} = this.state;
    const layerProps = this._getLayerProps(layerSettings);

    const layer = new ScatterplotLayer({
      id: 'scatterplot-layer',
      ...layerProps
    });

    if (selectedLayerId === layer.id && Number.isFinite(selectedObjectIndex)) {
      return [
        new ScatterplotLayer({
          id: 'scatterplot-layer',
          ...layerProps,
          highlightedObjectIndex: selectedObjectIndex
        })
      ];
    }

    return [layer];
  }

  _formatObjectProperties(object) {
    if (!object) return [];
    const props = [];
    const source = object;
    for (const key in source) {
      if (typeof source[key] !== 'function') {
        props.push({
          key,
          value: formatPropertyValue(source[key])
        });
      }
    }
    return props;
  }

  _computeCurrentRenderedProps() {
    const {selected, layerSettings} = this.state;
    if (!selected || !selected.object) return null;
    const layerProps = this._getLayerProps(layerSettings);
    return computeRenderedProperties(layerProps, selected.object);
  }

  render() {
    const {selected, compareMode, savedState, layerSettings} = this.state;
    const objectProps = selected ? this._formatObjectProperties(selected.object) : [];
    const currentRenderedProps = this._computeCurrentRenderedProps();

    return (
      <div id="root">
        <div className="map-container">
          <DeckGL
            initialViewState={INITIAL_VIEW_STATE}
            controller={true}
            layers={this._renderLayers()}
            onClick={this._onSelectObject.bind(this)}
          />
        </div>

        <div id="control-panel">
          <div className={`selection-panel ${selected ? 'active' : 'inactive'}`}>
            <h4>
              Selection Status: {selected ? 'ACTIVE ✓' : 'INACTIVE'}
            </h4>
            
            {!selected ? (
              <div className="instructions">
                <p>Click on any point on the map to select it.</p>
                <p style={{marginTop: '8px', fontStyle: 'italic'}}>
                  <b>Demo:</b> The map shows 5 sample points. Click one to see the selection features.
                </p>
                <p style={{margin: '8px 0 0', color: '#999'}}>
                  Once selected, you can:
                </p>
                <ul>
                  <li>View object properties and rendered values</li>
                  <li>Use Compare Mode to test parameter changes</li>
                  <li>See highlighted object on map</li>
                </ul>
              </div>
            ) : (
              <div>
                <div className="info-card">
                  <p><b>Layer:</b> ScatterplotLayer</p>
                  <p><b>Object Index:</b> {selected.index ?? 'N/A'}</p>
                  <p><b>Coordinates:</b> {selected.coordinate ? `[${selected.coordinate.map(c => c.toFixed(4)).join(', ')}]` : 'N/A'}</p>
                </div>

                <div className="button-group">
                  <button
                    onClick={this._onToggleCompareMode.bind(this)}
                    className={`btn-primary ${compareMode ? 'active' : ''}`}
                  >
                    {compareMode ? 'Exit Compare Mode' : 'Enter Compare Mode'}
                  </button>
                  {compareMode && (
                    <button
                      onClick={this._onRestoreSavedState.bind(this)}
                      className="btn-success"
                    >
                      Restore Saved State
                    </button>
                  )}
                </div>

                {compareMode && savedState && (
                  <div className="compare-mode-notice">
                    <p>📌 Compare Mode Active</p>
                    <p>Current state is saved. Adjust parameters below and observe:</p>
                    <ul>
                      <li>Map: Highlighted object shows current parameter effect</li>
                      <li>Panel: "Current Values" updates in real-time</li>
                      <li>Click "Restore Saved State" to revert</li>
                    </ul>
                  </div>
                )}

                {objectProps.length > 0 && (
                  <div className="properties-panel">
                    <p>📋 Object Properties (Raw Data):</p>
                    <div className="properties-container">
                      {objectProps.map((prop, i) => (
                        <div key={i} className="property-row">
                          <span className="key">{prop.key}:</span>
                          <span className="value">{prop.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {currentRenderedProps && Object.keys(currentRenderedProps).length > 0 && (
                  <div className="properties-panel">
                    <p>🎨 Rendered Values (Current):</p>
                    <div className={`properties-container ${compareMode ? 'current-values' : ''}`}>
                      {Object.entries(currentRenderedProps).map(([key, value], i) => {
                        let changed = false;
                        if (compareMode && savedState && savedState.renderedProps) {
                          const savedValue = savedState.renderedProps[key];
                          changed = JSON.stringify(savedValue) !== JSON.stringify(value);
                        }
                        return (
                          <div key={key} className={`property-row ${changed ? 'changed' : ''}`}>
                            <span className="key">{key}:</span>
                            <span className="value">
                              {formatPropertyValue(value)}
                              {changed && (
                                <span className="changed-badge">← CHANGED</span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {compareMode && savedState && savedState.renderedProps && (
                      <div>
                        <p style={{margin: '8px 0 6px', fontWeight: 'bold', color: '#555'}}>
                          📌 Saved Values (Before Changes):
                        </p>
                        <div className="properties-container saved-values">
                          {Object.entries(savedState.renderedProps).map(([key, value], i) => {
                            const currentValue = currentRenderedProps[key];
                            const changed = JSON.stringify(value) !== JSON.stringify(currentValue);
                            return (
                              <div key={key} className={`property-row ${changed ? 'changed' : ''}`}>
                                <span className="key">{key}:</span>
                                <span className="value">
                                  {formatPropertyValue(value)}
                                  {changed && (
                                    <span className="changed-badge">← ORIGINAL</span>
                                  )}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div style={{padding: '0 20px'}}>
            <h4>Quick Test Buttons</h4>
            <div style={{display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px'}}>
              <button
                onClick={() => this._onAutoSelectPoint(0)}
                style={{padding: '8px 12px', backgroundColor: '#2196f3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'}}
              >
                Select Point A (Blue)
              </button>
              <button
                onClick={() => this._onAutoSelectPoint(1)}
                style={{padding: '8px 12px', backgroundColor: '#f44336', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'}}
              >
                Select Point B (Red)
              </button>
              <button
                onClick={() => this._onAutoSelectPoint(2)}
                style={{padding: '8px 12px', backgroundColor: '#2196f3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'}}
              >
                Select Point C (Blue)
              </button>
              <button
                onClick={() => this._onAutoSelectPoint(3)}
                style={{padding: '8px 12px', backgroundColor: '#2196f3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'}}
              >
                Select Point D (Blue)
              </button>
              <button
                onClick={() => this._onAutoSelectPoint(4)}
                style={{padding: '8px 12px', backgroundColor: '#f44336', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'}}
              >
                Select Point E (Red)
              </button>
            </div>
          </div>

          <div style={{padding: '0 20px'}}>
            <button
              onClick={this._onClearSelection.bind(this)}
              className="btn-danger"
              style={{width: '100%', padding: '10px', margin: '10px 0', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', color: 'white'}}
            >
              Clear Selection
            </button>
          </div>

          <div style={{padding: '0 20px'}}>
            <h4>Layer Parameters</h4>
            <div className="layer-controls">
              <div className="input-group">
                <label>radiusScale:</label>
                <div className="input">
                  <input
                    type="range"
                    min="0.1"
                    max="5"
                    step="0.1"
                    value={layerSettings.radiusScale}
                    onChange={(e) => this._onUpdateLayerSetting('radiusScale', parseFloat(e.target.value))}
                  />
                  <span style={{marginLeft: '8px', fontFamily: 'monospace'}}>{layerSettings.radiusScale.toFixed(1)}</span>
                </div>
              </div>

              <div className="input-group">
                <label>opacity:</label>
                <div className="input">
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={layerSettings.opacity}
                    onChange={(e) => this._onUpdateLayerSetting('opacity', parseFloat(e.target.value))}
                  />
                  <span style={{marginLeft: '8px', fontFamily: 'monospace'}}>{layerSettings.opacity.toFixed(1)}</span>
                </div>
              </div>

              <div className="input-group">
                <label>
                  <input
                    type="checkbox"
                    checked={layerSettings.autoHighlight}
                    onChange={(e) => this._onUpdateLayerSetting('autoHighlight', e.target.checked)}
                  />
                  autoHighlight
                </label>
              </div>
            </div>
          </div>

          <div style={{padding: '0 20px'}}>
            <h4>Test Steps</h4>
            
            <div className="test-step">
              <h5>Test 1: Point Selection</h5>
              <p><b>Action:</b> Click any point on the map</p>
              <ul>
                <li>The point should be highlighted (cyan color)</li>
                <li>Selection Status should change to "ACTIVE ✓"</li>
                <li>Object properties should be displayed</li>
                <li>Rendered values (colors, radius) should be calculated</li>
              </ul>
              <p className="expected">
                <b>Expected:</b> The selected point turns cyan. Panel shows details about the point.
              </p>
            </div>

            <div className="test-step">
              <h5>Test 2: Compare Mode</h5>
              <p><b>Action:</b> With a point selected, click "Enter Compare Mode"</p>
              <ul>
                <li>Current state is saved</li>
                <li>"Restore Saved State" button appears</li>
                <li>Notice appears: "Compare Mode Active"</li>
              </ul>
              <p className="expected">
                <b>Expected:</b> UI shows compare mode is active, with restore option.
              </p>
            </div>

            <div className="test-step">
              <h5>Test 3: Parameter Change Visualization</h5>
              <p><b>Action:</b> In Compare Mode, adjust radiusScale slider</p>
              <ul>
                <li>The highlighted point's size changes on map</li>
                <li>"Current Values" panel shows updated values</li>
                <li>Changed values have red background + "← CHANGED" badge</li>
                <li>"Saved Values" panel shows original values</li>
              </ul>
              <p className="expected">
                <b>Expected:</b> Visual changes on map, and clear comparison in panel showing what changed.
              </p>
            </div>

            <div className="test-step">
              <h5>Test 4: Restore State</h5>
              <p><b>Action:</b> Click "Restore Saved State"</p>
              <ul>
                <li>All parameters revert to original values</li>
                <li>Point size returns to original</li>
                <li>"CHANGED" badges disappear</li>
              </ul>
              <p className="expected">
                <b>Expected:</b> Everything returns to the state before Compare Mode was entered.
              </p>
            </div>

            <div className="test-step">
              <h5>Test 5: Clear Selection</h5>
              <p><b>Action:</b> Click "Clear Selection" button</p>
              <ul>
                <li>Highlight on map disappears</li>
                <li>Selection Status changes to "INACTIVE"</li>
                <li>Details panel is replaced with instructions</li>
                <li>Compare Mode is exited (if active)</li>
              </ul>
              <p className="expected">
                <b>Expected:</b> Clean slate, ready for new selection.
              </p>
            </div>
          </div>
        </div>

        {selected && (
          <div id="layer-info">
            <div className="selected-info">
              <h4>Selected</h4>
              <span>
                Layer: ScatterplotLayer | Index: {selected.index} | Name: {selected.object?.name || 'N/A'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }
}
