import React from 'react';
import {
  Bot,
  BookOpen,
  Calendar,
  FileText,
  CheckCircle2,
  TrendingUp,
  Lightbulb,
  Settings,
  Send,
  Upload,
  Trash2,
  Search,
  Award,
  Flame,
  Clock,
  Play,
  Pause,
  RotateCcw,
  Layers,
  User,
  Lock,
  Mail,
  LogOut,
  GraduationCap,
  Eye,
  EyeOff,
  Compass,
  X,
  ArrowUpRight,
  AlertCircle,
  Loader2,
  Menu,
  Plus,
  MessageSquare,
  ChevronDown,
  ChevronRight,
  Square,
  Wrench,
} from 'lucide-react';

const withIcon = (LucideComponent) => ({ className = 'w-4 h-4', strokeWidth = 1.5, ...props }) => (
  <LucideComponent className={className} strokeWidth={strokeWidth} aria-hidden="true" {...props} />
);

export const BrandMark = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
    <path d="M8 7h8" />
    <path d="M8 11h6" />
  </svg>
);

export const BotIcon = withIcon(Bot);
export const CompassIcon = withIcon(Compass);
export const BookOpenIcon = withIcon(BookOpen);
export const CalendarIcon = withIcon(Calendar);
export const FileTextIcon = withIcon(FileText);
export const CheckCircleIcon = withIcon(CheckCircle2);
export const TrendingUpIcon = withIcon(TrendingUp);
export const LightbulbIcon = withIcon(Lightbulb);
export const SettingsIcon = withIcon(Settings);
export const SendIcon = withIcon(Send);
export const UploadCloudIcon = withIcon(Upload);
export const TrashIcon = withIcon(Trash2);
export const SearchIcon = withIcon(Search);
export const AwardIcon = withIcon(Award);
export const FlameIcon = withIcon(Flame);
export const ClockIcon = withIcon(Clock);
export const PlayIcon = withIcon(Play);
export const PauseIcon = withIcon(Pause);
export const RefreshCwIcon = withIcon(RotateCcw);
export const LayersIcon = withIcon(Layers);
export const UserIcon = withIcon(User);
export const LockIcon = withIcon(Lock);
export const MailIcon = withIcon(Mail);
export const LogOutIcon = withIcon(LogOut);
export const GraduationCapIcon = withIcon(GraduationCap);
export const EyeIcon = withIcon(Eye);
export const EyeOffIcon = withIcon(EyeOff);
export const CloseIcon = withIcon(X);
export const ArrowUpRightIcon = withIcon(ArrowUpRight);
export const AlertCircleIcon = withIcon(AlertCircle);
export const LoaderIcon = withIcon(Loader2);
export const MenuIcon = withIcon(Menu);
export const PlusIcon = withIcon(Plus);
export const MessageSquareIcon = withIcon(MessageSquare);
export const ChevronDownIcon = withIcon(ChevronDown);
export const ChevronRightIcon = withIcon(ChevronRight);
export const SquareIcon = withIcon(Square);
export const WrenchIcon = withIcon(Wrench);
