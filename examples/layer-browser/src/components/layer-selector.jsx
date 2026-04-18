// deck.gl
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors

import React, {PureComponent} from 'react';
import LayerControls from './layer-controls';
import PropTypes from 'prop-types';

const propTypes = {
  examples: PropTypes.object,
  activeExamples: PropTypes.object,
  onToggleLayer: PropTypes.func.isRequired,
  onUpdateLayer: PropTypes.func.isRequired,
  selectedLayerName: PropTypes.string
};

export default class LayerSelector extends PureComponent {
  _renderExampleButton(exampleName, example) {
    const {activeExamples, selectedLayerName} = this.props;

    const settings = activeExamples[exampleName];
    const isSelected = selectedLayerName === exampleName;

    return (
      <div key={exampleName} style={{position: 'relative'}}>
        <div className={`checkbox ${isSelected ? 'checkbox-selected' : ''}`}>
          <input
            type="checkbox"
            id={exampleName}
            checked={Boolean(settings)}
            onChange={() => this.props.onToggleLayer(exampleName, example)}
          />
          <label htmlFor={exampleName}>
            <span>{exampleName}</span>
            {isSelected && (
              <span
                style={{
                  marginLeft: '8px',
                  fontSize: '11px',
                  color: '#e65100',
                  fontWeight: 'bold',
                  backgroundColor: '#fff3e0',
                  padding: '2px 6px',
                  borderRadius: '3px'
                }}
              >
                SELECTED
              </span>
            )}
          </label>
        </div>

        {settings && (
          <div style={{
            marginLeft: '20px',
            padding: '8px',
            backgroundColor: isSelected ? '#fff8e1' : 'transparent',
            borderLeft: isSelected ? '3px solid #ff9800' : 'none',
            borderRadius: isSelected ? '0 4px 4px 0' : '0'
          }}>
            <LayerControls
              settings={settings}
              layer={example.layer}
              propTypes={example.propTypes}
              onChange={this.props.onUpdateLayer.bind(this, exampleName)}
            />
          </div>
        )}
      </div>
    );
  }

  _renderExampleCategories(examples) {
    return Object.keys(examples).map(categoryName => {
      const category = examples[categoryName];
      return (
        <div key={categoryName}>
          <h4>{categoryName}</h4>
          {Object.keys(category).map(exampleName =>
            this._renderExampleButton(exampleName, category[exampleName])
          )}
        </div>
      );
    });
  }

  render() {
    return (
      <div className="layer-selector">{this._renderExampleCategories(this.props.examples)}</div>
    );
  }
}

LayerSelector.propTypes = propTypes;
