// deck.gl
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors

/* global window */

// deck.gl ES6 components
import {
  MapView,
  FirstPersonView,
  OrbitView,
  AmbientLight,
  DirectionalLight,
  LightingEffect,
  PostProcessEffect
} from '@deck.gl/core';
import {SolidPolygonLayer} from '@deck.gl/layers';

import React, {PureComponent} from 'react';
import autobind from 'react-autobind';

import {Matrix4} from '@math.gl/core';

import LayerSelector from './components/layer-selector';
import LayerControls from './components/layer-controls';

import LAYER_CATEGORIES from './examples';
import Map from './map';
import * as dataSamples from './data-samples';

import {ink} from '@luma.gl/effects';

const AMBIENT_LIGHT = new AmbientLight({
  color: [255, 255, 255],
  intensity: 1.2
});

const DIRECTIONAL_LIGHT = new DirectionalLight({
  color: [255, 255, 255],
  intensity: 3.0,
  direction: [-3, -1, -9]
});

const DIRECTIONAL_LIGHT_SHADOW = new DirectionalLight({
  color: [255, 255, 255],
  intensity: 3.0,
  direction: [-3, -1, -9],
  _shadow: true
});

const GLOBAL_LIGHTING = new LightingEffect({
  AMBIENT_LIGHT,
  DIRECTIONAL_LIGHT
});

const GLOBAL_LIGHTING_WITH_SHADOW = new LightingEffect({
  AMBIENT_LIGHT,
  DIRECTIONAL_LIGHT_SHADOW
});

const POST_PROCESS = new PostProcessEffect(ink, {strength: 0.5});

const LAND_COVER = [
  [
    [-122.3, 37.7],
    [-122.3, 37.9],
    [-122.6, 37.9],
    [-122.6, 37.7]
  ]
];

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
      ['opacity', 'pickable', 'autoHighlight', 'highlightColor', 'visible', 'radiusScale', 'radiusMinPixels', 'radiusMaxPixels', 'lineWidthScale', 'lineWidthMinPixels', 'elevationScale'].includes(key)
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

// ---- View ---- //
export default class App extends PureComponent {
  constructor(props) {
    super(props);
    autobind(this);

    this.state = props.state || {
      activeExamples: {
        ScatterplotLayer: true
      },
      settings: {
        shadow: false,
        postProcessing: false,
        orthographic: false,
        multiview: false,
        infovis: false,
        useDevicePixels: true,
        pickingRadius: 0,
        drawPickingColors: false,
        interleaved: true,

        separation: 0,
        rotationZ: 0,
        rotationX: 0
      },

      enableDepthPickOnClick: false,
      shakeCamera: false,

      selected: null,
      selectedLayerId: null,
      selectedObjectIndex: null,
      selectedLayerName: null,

      compareMode: false,
      savedState: null,
      currentProps: null
    };

    this.mapRef = React.createRef();
    this.layerNameMap = {};
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevState !== this.state) {
      this.props.onStateChange(this.state);
    }
  }

  _buildLayerNameMap() {
    this.layerNameMap = {};
    for (const categoryName of Object.keys(LAYER_CATEGORIES)) {
      for (const exampleName of Object.keys(LAYER_CATEGORIES[categoryName])) {
        const example = LAYER_CATEGORIES[categoryName][exampleName];
        const layerProps = Object.assign({}, example.props);
        if (example.getData && !example.props.data) {
          layerProps.data = example.getData();
        }
        const layer = new example.layer(layerProps);
        this.layerNameMap[layer.id] = exampleName;
      }
    }
  }

  _getSize() {
    return {width: window.innerWidth, height: window.innerHeight};
  }

  _onToggleLayer(exampleName, example) {
    const activeExamples = {...this.state.activeExamples};
    activeExamples[exampleName] = !activeExamples[exampleName];
    this.setState({activeExamples});
  }

  _onUpdateLayerSettings(exampleName, settings) {
    const activeExamples = {...this.state.activeExamples};
    activeExamples[exampleName] = {
      ...activeExamples[exampleName],
      ...settings
    };
    this.setState({activeExamples});
  }

  _onUpdateContainerSettings(settings) {
    this.setState({settings});
  }

  _onPickObjects() {
    const {width, height} = this._getSize();
    this.mapRef.current.pickObjects({x: 0, y: 0, width, height});
  }

  _multiDepthPick({x, y}) {
    this.mapRef.current.pickMultipleObjects({x, y, unproject3D: true});
  }

  _findLayerNameByLayerId(layerId) {
    if (Object.keys(this.layerNameMap).length === 0) {
      this._buildLayerNameMap();
    }
    return this.layerNameMap[layerId] || null;
  }

  _onAutoSelectPoint(pointIndex) {
    const points = dataSamples.points;
    if (!points || !points[pointIndex]) return;

    const point = points[pointIndex];
    const scatterplotExample = LAYER_CATEGORIES['Core Layers - LngLat']?.['ScatterplotLayer'];
    
    if (!scatterplotExample) return;

    const layerProps = Object.assign({}, scatterplotExample.props);
    if (scatterplotExample.getData && !scatterplotExample.props.data) {
      layerProps.data = scatterplotExample.getData();
    }

    const layer = new scatterplotExample.layer(layerProps);
    const layerName = 'ScatterplotLayer';

    this.setState({
      selected: {
        object: point,
        layer: layer,
        index: pointIndex,
        coordinate: point.COORDINATES
      },
      selectedLayerId: layer.id,
      selectedObjectIndex: pointIndex,
      selectedLayerName: layerName
    });
  }

  _onSelectObject(info) {
    if (info && info.object && info.layer) {
      const layerName = this._findLayerNameByLayerId(info.layer.id);
      this.setState({
        selected: info,
        selectedLayerId: info.layer.id,
        selectedObjectIndex: info.index,
        selectedLayerName: layerName
      });
    } else {
      this.setState({
        selected: null,
        selectedLayerId: null,
        selectedObjectIndex: null,
        selectedLayerName: null
      });
    }
  }

  _onClearSelection() {
    this.setState({
      selected: null,
      selectedLayerId: null,
      selectedObjectIndex: null,
      selectedLayerName: null
    });
  }

  _onToggleCompareMode() {
    const {compareMode, selected, activeExamples} = this.state;
    if (!compareMode && selected) {
      const layerName = this._findLayerNameByLayerId(selected.layer.id);
      if (layerName && activeExamples[layerName]) {
        this.setState({
          compareMode: true,
          savedState: {
            layerName,
            settings: JSON.parse(JSON.stringify(activeExamples[layerName])),
            selectedObjectIndex: selected.index,
            renderedProps: this._computeCurrentRenderedProps()
          }
        });
      }
    } else {
      this.setState({
        compareMode: false,
        savedState: null
      });
    }
  }

  _onRestoreSavedState() {
    const {savedState, activeExamples} = this.state;
    if (savedState) {
      const newActiveExamples = {...activeExamples};
      newActiveExamples[savedState.layerName] = JSON.parse(JSON.stringify(savedState.settings));
      this.setState({
        activeExamples: newActiveExamples
      });
    }
  }

  _computeCurrentRenderedProps() {
    const {selected, activeExamples} = this.state;
    if (!selected || !selected.object) return null;

    const layerName = this._findLayerNameByLayerId(selected.layer.id);
    if (!layerName || !activeExamples[layerName]) return null;

    const example = null;
    for (const categoryName of Object.keys(LAYER_CATEGORIES)) {
      if (LAYER_CATEGORIES[categoryName][layerName]) {
        const ex = LAYER_CATEGORIES[categoryName][layerName];
        const settings = activeExamples[layerName];
        const layerProps = Object.assign({}, ex.props, settings);
        return computeRenderedProperties(layerProps, selected.object);
      }
    }
    return null;
  }

  _renderExampleLayer(example, settings, index) {
    const {layer: Layer, props, getData, initialize, isInitialized} = example;
    const {selectedLayerId, selectedObjectIndex} = this.state;

    if (getData && !props.data) {
      props.data = getData();
    }

    if (initialize && !isInitialized) {
      initialize();
      example.isInitialized = true;
    }

    const layerProps = Object.assign({}, props, settings);
    Object.assign(layerProps, {
      modelMatrix: this._getModelMatrix(index, layerProps.coordinateSystem)
    });

    const layer = new Layer(layerProps);

    if (selectedLayerId === layer.id && Number.isFinite(selectedObjectIndex)) {
      layerProps.highlightedObjectIndex = selectedObjectIndex;
      return new Layer(layerProps);
    }

    return layer;
  }

  _renderExamples() {
    let index = 1;
    const layers = [];
    const {activeExamples} = this.state;

    for (const categoryName of Object.keys(LAYER_CATEGORIES)) {
      for (const exampleName of Object.keys(LAYER_CATEGORIES[categoryName])) {
        const settings = activeExamples[exampleName];
        if (settings) {
          const example = LAYER_CATEGORIES[categoryName][exampleName];
          const layer = this._renderExampleLayer(example, settings, index++);

          if (typeof settings !== 'object') {
            activeExamples[exampleName] = LayerControls.getSettings(layer.props, example.props);
          }

          layers.push(layer);
        }
      }
    }
    return layers;
  }

  _getModelMatrix(index, coordinateSystem) {
    const {
      settings: {separation}
    } = this.state;
    const modelMatrix = new Matrix4().translate([0, 0, 5 * index * separation]);

    switch (coordinateSystem) {
      case 'meter-offsets':
      case 'cartesian':
        const {
          settings: {rotationZ, rotationX}
        } = this.state;
        modelMatrix.rotateZ(index * rotationZ * Math.PI);
        modelMatrix.rotateX(index * rotationX * Math.PI);
        break;
      default:
        break;
    }

    return modelMatrix;
  }

  _getViews() {
    const {infovis, multiview, orthographic} = this.state.settings;
    let views;

    if (infovis) {
      views = new OrbitView({
        id: 'infovis',
        controller: true,
        fov: 50,
        minZoom: 0,
        maxZoom: 20
      });
    } else if (multiview) {
      views = [
        new FirstPersonView({
          id: 'first-person',
          height: '50%',
          viewState: {id: 'basemap', position: [0, 0, 50]}
        }),
        new MapView({
          id: 'basemap',
          controller: true,
          y: '50%',
          height: '50%',
          position: [0, 0, 0],
          orthographic
        })
      ];
    } else {
      views = new MapView({
        id: 'basemap',
        controller: true,
        position: [0, 0, 0],
        repeat: true,
        orthographic
      });
    }
    return views;
  }

  _getEffects() {
    const {shadow, postProcessing} = this.state.settings;

    return [
      shadow ? GLOBAL_LIGHTING_WITH_SHADOW : GLOBAL_LIGHTING,
      postProcessing && POST_PROCESS
    ].filter(Boolean);
  }

  _formatObjectProperties(object) {
    if (!object) return [];

    const props = [];
    const source = object.properties || object;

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

  _renderSelectionPanel() {
    const {selected, compareMode, savedState, selectedLayerName} = this.state;

    if (!selected) {
      return (
        <div
          style={{
            padding: '12px 20px',
            backgroundColor: '#f5f5f5',
            borderBottom: '2px solid #e0e0e0'
          }}
        >
          <h4
            style={{
              marginTop: 0,
              marginBottom: '8px',
              color: '#666'
            }}
          >
            Selection Status: INACTIVE
          </h4>
          <div style={{fontSize: '12px', color: '#666'}}>
            <p style={{margin: '4px 0'}}>
              Click on any pickable object on the map to select it.
            </p>
            <p style={{margin: '4px 0', fontStyle: 'italic'}}>
              <b>Demo:</b> Enable "ScatterplotLayer" or "TextLayer" and click on a marker.
            </p>
            <p style={{margin: '8px 0 0', color: '#999'}}>
              Once selected, you can:
            </p>
            <ul style={{margin: '4px 0 0 20px', padding: 0, color: '#999'}}>
              <li>View object properties and rendered values</li>
              <li>Use Compare Mode to test parameter changes</li>
              <li>See which layer the object belongs to</li>
            </ul>
          </div>
        </div>
      );
    }

    const objectProps = this._formatObjectProperties(selected.object);
    const currentRenderedProps = this._computeCurrentRenderedProps();

    return (
      <div
        style={{
          padding: '12px 20px',
          backgroundColor: '#fff3e0',
          borderBottom: '2px solid #e65100'
        }}
      >
        <h4
          style={{
            marginTop: 0,
            marginBottom: '8px',
            color: '#e65100'
          }}
        >
          Selection Status: ACTIVE ✓
        </h4>

        <div style={{fontSize: '12px', color: '#333'}}>
          <div
            style={{
              background: 'white',
              borderRadius: '4px',
              padding: '8px 12px',
              marginBottom: '10px',
              border: '1px solid #ffcc80'
            }}
          >
            <p style={{margin: '4px 0'}}>
              <b>Layer:</b> {selected.layer?.id || 'N/A'}
              {selectedLayerName && (
                <span style={{color: '#e65100', marginLeft: '8px'}}>
                  ({selectedLayerName})
                </span>
              )}
            </p>
            <p style={{margin: '4px 0'}}>
              <b>Object Index:</b> {selected.index ?? 'N/A'}
            </p>
            <p style={{margin: '4px 0'}}>
              <b>Coordinates:</b>{' '}
              {selected.coordinate ? `[${selected.coordinate.map(c => c.toFixed(4)).join(', ')}]` : 'N/A'}
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              gap: '8px',
              marginBottom: '10px'
            }}
          >
            <button
              onClick={this._onToggleCompareMode}
              style={{
                flex: 1,
                padding: '8px',
                backgroundColor: compareMode ? '#e65100' : '#ff9800',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                fontWeight: 'bold'
              }}
            >
              {compareMode ? 'Exit Compare Mode' : 'Enter Compare Mode'}
            </button>
            {compareMode && (
              <button
                onClick={this._onRestoreSavedState}
                style={{
                  flex: 1,
                  padding: '8px',
                  backgroundColor: '#4caf50',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontWeight: 'bold'
                }}
              >
                Restore Saved State
              </button>
            )}
          </div>

          {compareMode && savedState && (
            <div
              style={{
                background: '#fff8e1',
                borderRadius: '4px',
                padding: '10px',
                marginBottom: '10px',
                border: '1px dashed #ffb74d'
              }}
            >
              <p style={{margin: '0 0 8px', fontWeight: 'bold', color: '#ef6c00'}}>
                📌 Compare Mode Active
              </p>
              <p style={{margin: '4px 0', fontSize: '11px', color: '#666'}}>
                Current state is saved. Adjust parameters below and observe:
              </p>
              <ul style={{margin: '4px 0 0 16px', padding: 0, fontSize: '11px', color: '#666'}}>
                <li>Map: Highlighted object shows current parameter effect</li>
                <li>Panel: "Current Values" updates in real-time</li>
                <li>Click "Restore Saved State" to revert</li>
              </ul>
            </div>
          )}

          {objectProps.length > 0 && (
            <div style={{marginBottom: '10px'}}>
              <p style={{margin: '0 0 6px', fontWeight: 'bold', color: '#555'}}>
                📋 Object Properties (Raw Data):
              </p>
              <div
                style={{
                  background: '#fafafa',
                  borderRadius: '4px',
                  padding: '8px',
                  maxHeight: '120px',
                  overflowY: 'auto',
                  border: '1px solid #e0e0e0'
                }}
              >
                {objectProps.slice(0, 10).map((prop, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '2px 4px',
                      borderBottom: i < objectProps.length - 1 && i < 9 ? '1px solid #eee' : 'none'
                    }}
                  >
                    <span style={{color: '#666'}}>{prop.key}:</span>
                    <span style={{fontFamily: 'monospace', color: '#333'}}>{prop.value}</span>
                  </div>
                ))}
                {objectProps.length > 10 && (
                  <div style={{textAlign: 'center', color: '#999', fontSize: '11px', paddingTop: '4px'}}>
                    ... and {objectProps.length - 10} more properties
                  </div>
                )}
              </div>
            </div>
          )}

          {currentRenderedProps && Object.keys(currentRenderedProps).length > 0 && (
            <div>
              <p style={{margin: '0 0 6px', fontWeight: 'bold', color: '#555'}}>
                🎨 Rendered Values (Current):
              </p>
              <div
                style={{
                  background: compareMode ? '#e8f5e9' : '#fafafa',
                  borderRadius: '4px',
                  padding: '8px',
                  maxHeight: '150px',
                  overflowY: 'auto',
                  border: `1px solid ${compareMode ? '#81c784' : '#e0e0e0'}`
                }}
              >
                {Object.entries(currentRenderedProps).map(([key, value], i) => {
                  let changed = false;
                  if (compareMode && savedState && savedState.renderedProps) {
                    const savedValue = savedState.renderedProps[key];
                    changed = JSON.stringify(savedValue) !== JSON.stringify(value);
                  }

                  return (
                    <div
                      key={key}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '2px 4px',
                        borderBottom:
                          i < Object.keys(currentRenderedProps).length - 1 ? '1px solid #eee' : 'none',
                        backgroundColor: changed ? '#ffcdd2' : 'transparent'
                      }}
                    >
                      <span style={{color: '#666'}}>{key}:</span>
                      <span style={{fontFamily: 'monospace', color: '#333'}}>
                        {formatPropertyValue(value)}
                        {changed && (
                          <span style={{color: '#c62828', marginLeft: '4px'}}>
                            ← CHANGED
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>

              {compareMode && savedState && savedState.renderedProps && (
                <div style={{marginTop: '8px'}}>
                  <p style={{margin: '0 0 6px', fontWeight: 'bold', color: '#555'}}>
                    📌 Saved Values (Before Changes):
                  </p>
                  <div
                    style={{
                      background: '#fce4ec',
                      borderRadius: '4px',
                      padding: '8px',
                      maxHeight: '100px',
                      overflowY: 'auto',
                      border: '1px solid #f48fb1'
                    }}
                  >
                    {Object.entries(savedState.renderedProps).map(([key, value], i) => {
                      const currentValue = currentRenderedProps[key];
                      const changed = JSON.stringify(value) !== JSON.stringify(currentValue);

                      return (
                        <div
                          key={key}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            padding: '2px 4px',
                            borderBottom:
                              i < Object.keys(savedState.renderedProps).length - 1 ? '1px solid #f8bbd9' : 'none',
                            backgroundColor: changed ? '#ffcdd2' : 'transparent'
                          }}
                        >
                          <span style={{color: '#666'}}>{key}:</span>
                          <span style={{fontFamily: 'monospace', color: '#333'}}>
                            {formatPropertyValue(value)}
                            {changed && (
                              <span style={{color: '#c62828', marginLeft: '4px'}}>
                                ← ORIGINAL
                              </span>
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
      </div>
    );
  }

  render() {
    const {settings, activeExamples, selected, selectedLayerName} = this.state;

    return (
      <div>
        <Map
          ref={this.mapRef}
          layers={this._renderExamples()}
          onClick={this.state.enableDepthPickOnClick ? this._multiDepthPick : this._onSelectObject}
          views={this._getViews()}
          effects={this._getEffects()}
          settings={settings}
          shakeCamera={this.state.shakeCamera}
          selected={selected}
        />
        <div id="control-panel">
          {this._renderSelectionPanel()}

          <div style={{padding: '8px 16px', background: '#e3f2fd', borderBottom: '1px solid #bbdefb'}}>
            <div style={{fontSize: '11px', color: '#1565c0', marginBottom: '6px', fontWeight: 'bold'}}>
              🧪 Quick Test Buttons (For Auto-Testing)
            </div>
            <div style={{display: 'flex', flexWrap: 'wrap', gap: '4px'}}>
              <button
                onClick={() => this._onAutoSelectPoint(0)}
                style={{padding: '4px 8px', fontSize: '11px', background: '#2196f3', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer'}}
              >
                Select Point 0
              </button>
              <button
                onClick={() => this._onAutoSelectPoint(1)}
                style={{padding: '4px 8px', fontSize: '11px', background: '#2196f3', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer'}}
              >
                Select Point 1
              </button>
              <button
                onClick={() => this._onAutoSelectPoint(2)}
                style={{padding: '4px 8px', fontSize: '11px', background: '#2196f3', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer'}}
              >
                Select Point 2
              </button>
            </div>
          </div>

          <div style={{textAlign: 'center', padding: '8px 0', background: '#fafafa', borderBottom: '1px solid #e0e0e0'}}>
            <button
              onClick={this._onPickObjects}
              style={{margin: '0 4px', padding: '6px 12px'}}
            >
              <b>Pick Objects</b>
            </button>
            <button
              onClick={() =>
                this.setState({enableDepthPickOnClick: !this.state.enableDepthPickOnClick})
              }
              style={{margin: '0 4px', padding: '6px 12px'}}
            >
              <b>Multi Depth Pick ({this.state.enableDepthPickOnClick ? 'ON' : 'OFF'})</b>
            </button>
            <button
              onClick={() => this.setState({shakeCamera: !this.state.shakeCamera})}
              style={{margin: '0 4px', padding: '6px 12px'}}
            >
              <b>Shake Camera ({this.state.shakeCamera ? 'ON' : 'OFF'})</b>
            </button>
            <button
              onClick={this._onClearSelection}
              style={{margin: '0 4px', padding: '6px 12px', backgroundColor: '#ff5722', color: 'white', border: 'none', borderRadius: '3px'}}
            >
              <b>Clear Selection</b>
            </button>
          </div>

          <LayerControls
            title="Common Settings"
            settings={settings}
            onChange={this._onUpdateContainerSettings}
          />

          <LayerSelector
            activeExamples={activeExamples}
            examples={LAYER_CATEGORIES}
            onToggleLayer={this._onToggleLayer}
            onUpdateLayer={this._onUpdateLayerSettings}
            selectedLayerName={selectedLayerName}
          />
        </div>
      </div>
    );
  }
}
