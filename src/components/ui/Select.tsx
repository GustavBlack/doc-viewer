export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export default function Select({
  value,
  options,
  onChange,
  label,
  disabled = false,
  className = '',
}: SelectProps) {
  return (
    <label className={`select-row ${className}`}>
      {label && <span className="select-label">{label}</span>}
      <span className="select-wrap">
        <select
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}
