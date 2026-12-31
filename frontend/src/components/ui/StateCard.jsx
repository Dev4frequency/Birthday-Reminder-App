import Card from "./Card.jsx";

/**
 * The full-width panel a page shows instead of its content: nothing here yet,
 * or we couldn't load it.
 *
 * Both wore the same markup in three places, and keeping them one component
 * keeps the distinction the app spent real effort establishing — an empty list
 * and a failed load are different things, and saying "you have nothing" when
 * the truth is "we couldn't reach the server" reads as data loss.
 *
 * `tone="error"` is announced. A failure that appears silently while the user
 * is looking elsewhere is a failure they never learn about.
 */
const TONES = {
  empty: {
    border: "border-gray-200 dark:border-surface-700",
    iconWrap: "bg-primary-100 dark:bg-primary-900/20",
    role: undefined,
  },
  error: {
    border: "border-danger-200 dark:border-danger-800",
    iconWrap: "bg-danger-100 dark:bg-danger-900/20",
    role: "alert",
  },
};

const StateCard = ({
  tone = "empty",
  icon,
  title,
  description,
  action,
  className = "",
}) => {
  const style = TONES[tone] ?? TONES.empty;

  return (
    <Card
      padded={false}
      role={style.role}
      className={`text-center py-12 px-6 ${style.border} ${className}`}
    >
      {icon && (
        <div
          aria-hidden="true"
          className={`w-16 h-16 ${style.iconWrap} rounded-full flex items-center justify-center mx-auto mb-4`}
        >
          {icon}
        </div>
      )}
      <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-2">
        {title}
      </h3>
      {description && (
        <p className="text-gray-600 dark:text-gray-400 mb-6 max-w-md mx-auto">
          {description}
        </p>
      )}
      {action}
    </Card>
  );
};

export default StateCard;
