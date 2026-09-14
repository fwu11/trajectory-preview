import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FolderOpen, Pin, Plus, X } from 'lucide-react';
import FileUploader from './FileUploader';
import TrajectoryViewer from './TrajectoryViewer';
import ScrollLockButton from './ScrollLockButton';
import TrajectorySidebar from './TrajectorySidebar';
import './ComparisonPanel.css';

const MotionAside = motion.aside;

const ComparisonPanel = ({
  isOpen,
  data,
  dataKey,
  uploadsEnabled = false,
  canReplace = true,
  isDragActive,
  getRootProps,
  getInputProps,
  onClose,
  onReplaceClick,
  onResizeStart,
  onResizeKeyDown,
  panelWidth,
  panelWidthMin,
  panelWidthMax,
  scrollLocked,
  onToggleScroll,
  showScrollToggle,
  scrollRef,
  onFocus,
  trajectories = [],
  selectedIndex = 0,
  onSelectTrajectory,
  sidebarOpen = false,
  onToggleSidebar,
}) => {
  const rootProps = uploadsEnabled ? getRootProps({ className: 'comparison-panel' })
    : { className: 'comparison-panel' };
  const stopPanelClick = (event) => event.stopPropagation();

  return (
    <AnimatePresence>
      {isOpen && (
        <MotionAside
          {...rootProps}
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ duration: 0.24, ease: 'easeOut' }}
          style={{ '--comparison-panel-width': `${panelWidth}px` }}
        >
          <div
            className="comparison-panel__resize-handle"
            onPointerDown={onResizeStart}
            onKeyDown={onResizeKeyDown}
            role="separator"
            aria-orientation="vertical"
            aria-controls="comparison-panel-body"
            aria-label="Resize comparison panel"
            aria-valuemin={panelWidthMin}
            aria-valuemax={panelWidthMax}
            aria-valuenow={panelWidth}
            tabIndex={0}
          />
          <div className="comparison-panel__header">
            {showScrollToggle ? (
              <ScrollLockButton locked={scrollLocked} onClick={onToggleScroll} compact />
            ) : (
              <div className="comparison-panel__header-spacer" />
            )}
            <div className="comparison-panel__actions">
              {data && (
                <button
                  className="comparison-panel__icon-button"
                  disabled={!canReplace}
                  onClick={(event) => {
                    stopPanelClick(event);
                    onReplaceClick();
                  }}
                  title={uploadsEnabled ? 'Replace comparison trajectory' : '使用左侧当前轨迹更新对比'}
                  aria-label={uploadsEnabled ? 'Replace comparison trajectory' : 'Use primary trajectory for comparison'}
                >
                  {uploadsEnabled ? <FolderOpen size="1.125rem" /> : <Pin size="1.125rem" />}
                </button>
              )}
              <button
                className="comparison-panel__icon-button"
                onClick={(event) => {
                  stopPanelClick(event);
                  onClose();
                }}
                title="Close comparison panel"
                aria-label="Close comparison panel"
              >
                <X size="1.125rem" />
              </button>
            </div>
          </div>

          <div className={'comparison-panel__body' + (sidebarOpen && trajectories.length > 1
            ? ' comparison-panel__body--sidebar-open' : '')} id="comparison-panel-body">
            {uploadsEnabled && <input {...getInputProps()} />}
            {data ? (
              <>
                {trajectories.length > 1 && (
                  <TrajectorySidebar
                    placement="panel"
                    trajectories={trajectories}
                    selectedIndex={selectedIndex}
                    onSelect={onSelectTrajectory}
                    isOpen={sidebarOpen}
                    onToggle={onToggleSidebar}
                  />
                )}
                <TrajectoryViewer
                  key={dataKey}
                  data={data}
                  showTitle={false}
                  containerRef={scrollRef}
                  variant="panel"
                  onFocus={onFocus}
                />
                {uploadsEnabled && isDragActive && (
                  <div className="comparison-panel__drag-overlay">
                    Drop to replace comparison trajectory
                  </div>
                )}
              </>
            ) : uploadsEnabled ? (
              <FileUploader
                isDragActive={isDragActive}
                variant="panel"
                idleText="Drag 'n' drop a comparison JSON file here, or click to select one"
                activeText="Drop the comparison JSON file here ..."
              />
            ) : (
              <p className="comparison-panel__empty">从左侧选择轨迹后固定到此处进行对比。</p>
            )}
          </div>

          {uploadsEnabled && !data && (
            <button
              className="comparison-panel__cta"
              onClick={(event) => {
                stopPanelClick(event);
                onReplaceClick();
              }}
              aria-label="Select comparison file"
            >
              <Plus size="1rem" />
              Select comparison file
            </button>
          )}
        </MotionAside>
      )}
    </AnimatePresence>
  );
};

export default ComparisonPanel;
