import {
  AlertTriangle, AlignLeft, Banknote, BarChart3, Bell, BookOpen, Bookmark, Briefcase, Building2, Calendar, CheckSquare, ClipboardList, Clock, CreditCard, File, FileText, Flag,
  Folder, Gift, Globe, Heart, HelpCircle, Home, Image, Info, Key, Layers, Lightbulb, Link2, List, Lock, Mail, Map, MessageCircle, Package, Pencil, Phone, Search, Settings, Shield,
  ShoppingCart, Smartphone, Star, Tag, Truck, UserCheck, Users, Wallet, Wrench, Zap, type LucideIcon,
} from 'lucide-react'

// 페이지 아이콘. 디자인 가이드에 따라 이모지 대신 한 세트의 선형 아이콘을 쓴다.
export const ICONS: Record<string, [LucideIcon, string]> = {
  file: [File, '파일'], home: [Home, '홈'], book: [BookOpen, '가이드'], policy: [FileText, '정책서'], pay: [Banknote, '지급'], clock: [Clock, '시간'],
  pen: [Pencil, '작성'], info: [Info, '안내'], alert: [AlertTriangle, '주의'], lock: [Lock, '권한'], key: [Key, '열쇠'], shield: [Shield, '보안'],
  wallet: [Wallet, '지갑'], card: [CreditCard, '카드'], chart: [BarChart3, '통계'], list: [List, '목록'], clipboard: [ClipboardList, '클립보드'], check: [CheckSquare, '체크'],
  calendar: [Calendar, '일정'], users: [Users, '사람들'], user: [UserCheck, '담당자'], building: [Building2, '조리원'], briefcase: [Briefcase, '업무'], folder: [Folder, '폴더'],
  settings: [Settings, '설정'], wrench: [Wrench, '도구'], phone: [Phone, '전화'], mobile: [Smartphone, '모바일'], mail: [Mail, '메일'], chat: [MessageCircle, '대화'],
  bell: [Bell, '알림'], bulb: [Lightbulb, '아이디어'], help: [HelpCircle, '질문'], star: [Star, '별'], heart: [Heart, '하트'], flag: [Flag, '깃발'],
  bookmark: [Bookmark, '책갈피'], tag: [Tag, '태그'], link: [Link2, '링크'], image: [Image, '이미지'], layers: [Layers, '묶음'], package: [Package, '상품'],
  cart: [ShoppingCart, '장바구니'], truck: [Truck, '배송'], gift: [Gift, '선물'], globe: [Globe, '웹'], map: [Map, '지도'], search: [Search, '검색'], zap: [Zap, '번개'], text: [AlignLeft, '글'],
}
export function Icon({ name, size = 18, stroke = 1.7 }: { name: string; size?: number; stroke?: number }) {
  const C = (Object.hasOwn(ICONS, name) ? ICONS[name] : ICONS.file)[0]
  return <C size={size} strokeWidth={stroke} aria-hidden />
}
