const INPUT_SIZES = [160, 224, 320, 416, 512];

export default function Controls({ active, modelsReady, settings, onToggleCamera, onChange }) {
  return (
    <aside className="controls">
      <button
        type="button"
        className={`button${active ? ' button--stop' : ''}`}
        onClick={onToggleCamera}
        disabled={!modelsReady}
      >
        {!modelsReady ? 'Loading models…' : active ? 'Stop camera' : 'Start camera'}
      </button>

      <label className="field">
        <span className="field__label">
          Confidence threshold
          <span className="field__value">{settings.scoreThreshold.toFixed(2)}</span>
        </span>
        <input
          type="range"
          min="0.1"
          max="0.9"
          step="0.05"
          value={settings.scoreThreshold}
          onChange={(event) => onChange('scoreThreshold', Number(event.target.value))}
        />
        <span className="field__hint">Lower finds more faces, but also more false positives.</span>
      </label>

      <label className="field">
        <span className="field__label">
          Detector input size
          <span className="field__value">{settings.inputSize}px</span>
        </span>
        <input
          type="range"
          min="0"
          max={INPUT_SIZES.length - 1}
          step="1"
          value={INPUT_SIZES.indexOf(settings.inputSize)}
          onChange={(event) => onChange('inputSize', INPUT_SIZES[Number(event.target.value)])}
        />
        <span className="field__hint">Larger is more accurate on small faces, but slower.</span>
      </label>

      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.showLandmarks}
          onChange={(event) => onChange('showLandmarks', event.target.checked)}
        />
        <span>Show 68-point landmarks</span>
      </label>

      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.mirrored}
          onChange={(event) => onChange('mirrored', event.target.checked)}
        />
        <span>Mirror preview</span>
      </label>
    </aside>
  );
}
