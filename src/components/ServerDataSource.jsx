import React from 'react';
import { Database, LoaderCircle } from 'lucide-react';
import './ServerDataSource.css';

const ServerDataSource = ({
  label,
  files,
  selectedPath,
  isLoading,
  onSelect,
}) => {
  const emptyOptionLabel = files.length === 0 ? 'No JSON or JSONL files found' : 'Select a server file';

  return (
    <div className="server-data-source" title={`Read-only server source: ${label}`}>
      <Database size="1rem" aria-hidden="true" />
      <span className="server-data-source__label">{label}</span>
      <select
        aria-label="Server trajectory file"
        value={selectedPath}
        onChange={(event) => onSelect(event.target.value)}
        disabled={isLoading || files.length === 0}
      >
        {selectedPath === '' && <option value="">{emptyOptionLabel}</option>}
        {files.map((file) => (
          <option key={file.path} value={file.path}>
            {file.path}
          </option>
        ))}
      </select>
      {isLoading && (
        <LoaderCircle
          className="server-data-source__spinner"
          size="1rem"
          aria-label="Loading server trajectory"
        />
      )}
    </div>
  );
};

export default ServerDataSource;
