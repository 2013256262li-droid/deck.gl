// deck.gl
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors

import React, {PureComponent} from 'react';
import PropTypes from 'prop-types';
import autobind from 'react-autobind';
import {
  getPresets,
  savePreset,
  loadPreset,
  deletePreset,
  renamePreset,
  getDefaultState,
  encodeStateToURL,
  updateURLWithState,
  clearURLState
} from '../utils/preset-utils';

const propTypes = {
  currentState: PropTypes.object.isRequired,
  onLoadPreset: PropTypes.func.isRequired,
  onReset: PropTypes.func.isRequired
};

export default class PresetManager extends PureComponent {
  constructor(props) {
    super(props);
    autobind(this);

    this.state = {
      presets: getPresets(),
      newPresetName: '',
      editingPreset: null,
      editName: '',
      showShareModal: false,
      shareURL: ''
    };
  }

  _handleNewPresetNameChange(e) {
    this.setState({newPresetName: e.target.value});
  }

  _handleSavePreset() {
    const {newPresetName} = this.state;
    const {currentState} = this.props;

    if (!newPresetName.trim()) {
      alert('请输入预设名称');
      return;
    }

    const presets = savePreset(newPresetName.trim(), currentState);
    this.setState({
      presets,
      newPresetName: ''
    });
  }

  _handleLoadPreset(name) {
    const preset = loadPreset(name);
    if (preset) {
      this.props.onLoadPreset(preset);
    }
  }

  _handleDeletePreset(name) {
    if (confirm(`确定要删除预设 "${name}" 吗？`)) {
      const presets = deletePreset(name);
      this.setState({presets});
    }
  }

  _handleStartEdit(name) {
    this.setState({
      editingPreset: name,
      editName: name
    });
  }

  _handleEditNameChange(e) {
    this.setState({editName: e.target.value});
  }

  _handleConfirmEdit() {
    const {editingPreset, editName} = this.state;
    if (editName.trim() && editName.trim() !== editingPreset) {
      const presets = renamePreset(editingPreset, editName.trim());
      this.setState({
        presets,
        editingPreset: null,
        editName: ''
      });
    } else {
      this.setState({
        editingPreset: null,
        editName: ''
      });
    }
  }

  _handleCancelEdit() {
    this.setState({
      editingPreset: null,
      editName: ''
    });
  }

  _handleReset() {
    if (confirm('确定要重置所有设置吗？这将恢复到默认状态。')) {
      this.props.onReset();
    }
  }

  _handleGenerateShareLink() {
    const {currentState} = this.props;
    const url = new URL(window.location.href);
    const encoded = encodeStateToURL(currentState);
    if (encoded) {
      url.searchParams.set('state', encoded);
      this.setState({
        shareURL: url.toString(),
        showShareModal: true
      });
    }
  }

  _handleCopyShareLink() {
    const {shareURL} = this.state;
    navigator.clipboard.writeText(shareURL).then(() => {
      alert('链接已复制到剪贴板！');
    }).catch(() => {
      alert('复制失败，请手动复制：' + shareURL);
    });
  }

  _handleCloseShareModal() {
    this.setState({showShareModal: false, shareURL: ''});
  }

  _renderPresetList() {
    const {presets, editingPreset, editName} = this.state;
    const presetNames = Object.keys(presets).sort((a, b) => 
      presets[b].timestamp - presets[a].timestamp
    );

    if (presetNames.length === 0) {
      return (
        <div style={{padding: '10px', color: '#666', fontStyle: 'italic'}}>
          暂无保存的预设
        </div>
      );
    }

    return (
      <div className="preset-list">
        {presetNames.map(name => (
          <div key={name} className="preset-item">
            {editingPreset === name ? (
              <div style={{display: 'flex', alignItems: 'center', gap: '5px', flex: 1}}>
                <input
                  type="text"
                  value={editName}
                  onChange={this._handleEditNameChange}
                  style={{flex: 1, padding: '4px'}}
                  autoFocus
                />
                <button onClick={this._handleConfirmEdit} style={{padding: '4px 8px'}}>✓</button>
                <button onClick={this._handleCancelEdit} style={{padding: '4px 8px'}}>✗</button>
              </div>
            ) : (
              <>
                <span 
                  className="preset-name"
                  onClick={() => this._handleLoadPreset(name)}
                  title="点击加载此预设"
                >
                  {name}
                </span>
                <div className="preset-actions">
                  <button 
                    className="preset-action-btn"
                    onClick={() => this._handleStartEdit(name)}
                    title="重命名"
                  >
                    ✏️
                  </button>
                  <button 
                    className="preset-action-btn"
                    onClick={() => this._handleDeletePreset(name)}
                    title="删除"
                  >
                    🗑️
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    );
  }

  render() {
    const {newPresetName, showShareModal, shareURL} = this.state;

    return (
      <div className="preset-manager">
        <h4>预设管理</h4>
        
        <div className="preset-save-section">
          <input
            type="text"
            placeholder="输入预设名称..."
            value={newPresetName}
            onChange={this._handleNewPresetNameChange}
            className="preset-name-input"
          />
          <button onClick={this._handleSavePreset} className="save-preset-btn">
            保存当前状态
          </button>
        </div>

        <div className="preset-list-section">
          <h5>已保存的预设</h5>
          {this._renderPresetList()}
        </div>

        <div className="preset-actions-section">
          <button onClick={this._handleGenerateShareLink} className="share-btn">
            生成分享链接
          </button>
          <button onClick={this._handleReset} className="reset-btn">
            重置为默认
          </button>
        </div>

        {showShareModal && (
          <div className="share-modal-overlay" onClick={this._handleCloseShareModal}>
            <div className="share-modal" onClick={e => e.stopPropagation()}>
              <h5>分享链接</h5>
              <div className="share-url-container">
                <input
                  type="text"
                  readOnly
                  value={shareURL}
                  className="share-url-input"
                />
                <button onClick={this._handleCopyShareLink} className="copy-btn">
                  复制链接
                </button>
              </div>
              <p className="share-note">
                此链接包含当前所有图层配置和参数设置，可直接分享给他人使用。
              </p>
              <button onClick={this._handleCloseShareModal} className="close-modal-btn">
                关闭
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
}

PresetManager.propTypes = propTypes;
