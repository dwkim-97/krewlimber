import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
export function NoticeMarkdown({body}: {body: string}) {
  return (
    <div className="notice-body">
      <Markdown remarkPlugins={[remarkGfm, remarkBreaks]}>{body}</Markdown>
    </div>
  );
}
