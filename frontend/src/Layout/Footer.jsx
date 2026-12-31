import { Heart, ExternalLink } from "lucide-react";

const AUTHOR_NAME = "Yash Bisht";
const AUTHOR_URL = "mailto:y.yashbisht2020@gmail.com";

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className={`
        relative
        bg-gradient-to-br from-pink-50/50 via-primary-50/30 to-indigo-50/50 dark:from-gray-950 dark:via-surface-900 dark:to-black text-gray-700 dark:text-gray-300 border-pink-100 dark:border-surface-700
        border-t border-gray-200 dark:border-gray-700 transition-colors duration-200
        
      `}
    >
      <div className="max-w-7xl mx-auto px-4 py-4">
        <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-between space-y-2 sm:space-y-0">
          <div className="flex items-center space-x-2 text-sm">
            <span className="text-gray-600 dark:text-gray-400">
              © {currentYear} Made with
            </span>
            <Heart className="w-4 h-4 text-red-500 fill-current" />
            <span className="text-gray-600 dark:text-gray-400">by</span>
            <a
              href={AUTHOR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 transition-colors flex items-center space-x-1"
            >
              <span>{AUTHOR_NAME}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2 text-sm">
              <span className="text-gray-700 dark:text-gray-300 font-medium">
                Frequency
              </span>
              <span className="text-gray-500 dark:text-gray-500">🎂</span>
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-500">
              All Rights Reserved to y.yashbisht2020@gmail.com
            </div>
          </div>
        </div>

        <div className="sm:hidden flex justify-center mt-3 pt-2 border-t border-gray-100 dark:border-gray-800">
          <div className="text-xs text-gray-600 dark:text-gray-400">
            Never miss a birthday again
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
