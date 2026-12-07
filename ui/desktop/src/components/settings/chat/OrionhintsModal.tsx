import { useState, useEffect } from 'react';
import { Button } from '../../ui/button';
import { Check } from '../../icons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog';
import { errorMessage } from '../../../utils/conversionUtils';
import { defineMessages, useIntl } from '../../../i18n';

const i18n = defineMessages({
  dialogTitle: {
    id: 'orionhintsModal.dialogTitle',
    defaultMessage: 'Configure Project Hints (.orionhints)',
  },
  dialogDescription: {
    id: 'orionhintsModal.dialogDescription',
    defaultMessage:
      'Provide additional context about your project to improve communication with Orion',
  },
  helpText1: {
    id: 'orionhintsModal.helpText1',
    defaultMessage:
      '.orionhints is a text file used to provide additional context about your project and improve the communication with Orion.',
  },
  helpText2: {
    id: 'orionhintsModal.helpText2',
    defaultMessage:
      "Please make sure {bold} extension is enabled in the extensions page. This extension is required to use .orionhints. You'll need to restart your session for .orionhints updates to take effect.",
  },
  helpText3: {
    id: 'orionhintsModal.helpText3',
    defaultMessage: 'See {link} for more information.',
  },
  helpTextLink: {
    id: 'orionhintsModal.helpTextLink',
    defaultMessage: 'using .orionhints',
  },
  errorReading: {
    id: 'orionhintsModal.errorReading',
    defaultMessage: 'Error reading .orionhints file: {error}',
  },
  fileFound: {
    id: 'orionhintsModal.fileFound',
    defaultMessage: '.orionhints file found at: {filePath}',
  },
  fileCreating: {
    id: 'orionhintsModal.fileCreating',
    defaultMessage: 'Creating new .orionhints file at: {filePath}',
  },
  placeholder: {
    id: 'orionhintsModal.placeholder',
    defaultMessage: 'Enter project hints here...',
  },
  savedSuccessfully: {
    id: 'orionhintsModal.savedSuccessfully',
    defaultMessage: 'Saved successfully',
  },
  close: {
    id: 'orionhintsModal.close',
    defaultMessage: 'Close',
  },
  saving: {
    id: 'orionhintsModal.saving',
    defaultMessage: 'Saving...',
  },
  save: {
    id: 'orionhintsModal.save',
    defaultMessage: 'Save',
  },
  failedToAccess: {
    id: 'orionhintsModal.failedToAccess',
    defaultMessage: 'Failed to access .orionhints file',
  },
  failedToSave: {
    id: 'orionhintsModal.failedToSave',
    defaultMessage: 'Failed to save .orionhints file',
  },
  developer: {
    id: 'orionhintsModal.developer',
    defaultMessage: 'Developer',
  },
});

const HelpText = () => {
  const intl = useIntl();

  return (
    <div className="text-sm flex-col space-y-4 text-text-secondary">
      <p>{intl.formatMessage(i18n.helpText1)}</p>
      <p>
        {intl.formatMessage(i18n.helpText2, {
          bold: <span className="font-bold">{intl.formatMessage(i18n.developer)}</span>,
        })}
      </p>
      <p>
        {intl.formatMessage(i18n.helpText3, {
          link: (
            <Button
              variant="link"
              className="text-blue-500 hover:text-blue-600 p-0 h-auto"
              onClick={() =>
                window.open(
                  'https://orion-docs.ai/docs/guides/using-orionhints/',
                  '_blank'
                )
              }
            >
              {intl.formatMessage(i18n.helpTextLink)}
            </Button>
          ),
        })}
      </p>
    </div>
  );
};

const ErrorDisplay = ({ error }: { error: Error }) => {
  const intl = useIntl();

  return (
    <div className="text-sm text-text-secondary">
      <div className="text-red-600">
        {intl.formatMessage(i18n.errorReading, { error: errorMessage(error) })}
      </div>
    </div>
  );
};

const FileInfo = ({ filePath, found }: { filePath: string; found: boolean }) => {
  const intl = useIntl();

  return (
    <div className="text-sm font-medium mb-2">
      {found ? (
        <div className="text-green-600">
          <Check className="w-4 h-4 inline-block" />{' '}
          {intl.formatMessage(i18n.fileFound, { filePath })}
        </div>
      ) : (
        <div>{intl.formatMessage(i18n.fileCreating, { filePath })}</div>
      )}
    </div>
  );
};

interface OrionhintsModalProps {
  directory: string;
  setIsOrionhintsModalOpen: (isOpen: boolean) => void;
}

export const OrionhintsModal = ({ directory, setIsOrionhintsModalOpen }: OrionhintsModalProps) => {
  const intl = useIntl();
  const orionhintsFilePath = `${directory}/.orionhints`;
  const [orionhintsFile, setOrionhintsFile] = useState<string>('');
  const [orionhintsFileFound, setOrionhintsFileFound] = useState<boolean>(false);
  const [orionhintsFileReadError, setOrionhintsFileReadError] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    const fetchOrionhintsFile = async () => {
      try {
        const { file, error, found } = await window.electron.readOrionhints();
        setOrionhintsFile(file);
        setOrionhintsFileFound(found);
        setOrionhintsFileReadError(error ?? '');
      } catch (error) {
        console.error('Error fetching .orionhints file:', error);
        setOrionhintsFileReadError(intl.formatMessage(i18n.failedToAccess));
      }
    };
    if (directory) fetchOrionhintsFile();
  }, [directory, intl]);

  const writeFile = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      const saved = await window.electron.writeOrionhints(orionhintsFile);
      if (!saved) {
        throw new Error('Unable to save .orionhints');
      }
      setSaveSuccess(true);
      setOrionhintsFileFound(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error) {
      console.error('Error writing .orionhints file:', error);
      setOrionhintsFileReadError(intl.formatMessage(i18n.failedToSave));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={true} onOpenChange={(open) => setIsOrionhintsModalOpen(open)}>
      <DialogContent className="w-[80vw] max-w-[80vw] sm:max-w-[80vw] max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{intl.formatMessage(i18n.dialogTitle)}</DialogTitle>
          <DialogDescription>{intl.formatMessage(i18n.dialogDescription)}</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 pt-2 pb-4">
          <HelpText />

          <div>
            {orionhintsFileReadError ? (
              <ErrorDisplay error={new Error(orionhintsFileReadError)} />
            ) : (
              <div className="space-y-2">
                <FileInfo filePath={orionhintsFilePath} found={orionhintsFileFound} />
                <textarea
                  value={orionhintsFile}
                  className="w-full h-80 border rounded-md p-2 text-sm resize-none bg-background-primary text-text-primary border-border-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                  onChange={(event) => setOrionhintsFile(event.target.value)}
                  placeholder={intl.formatMessage(i18n.placeholder)}
                />
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          {saveSuccess && (
            <span className="text-green-600 text-sm flex items-center gap-1 mr-auto">
              <Check className="w-4 h-4" />
              {intl.formatMessage(i18n.savedSuccessfully)}
            </span>
          )}
          <Button variant="outline" onClick={() => setIsOrionhintsModalOpen(false)}>
            {intl.formatMessage(i18n.close)}
          </Button>
          <Button onClick={writeFile} disabled={isSaving}>
            {isSaving ? intl.formatMessage(i18n.saving) : intl.formatMessage(i18n.save)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
